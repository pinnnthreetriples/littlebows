"""Exact micro-dollar payroll accounting, holds, antifraud flagging, refunds, and payouts."""

from datetime import datetime, timedelta

from sqlalchemy import select

from shop_bot import analytics
from shop_bot.config import Settings
from shop_bot.db.models.antifraud import LinkedMember, UserSignal
from shop_bot.db.models.invoices import CRYPTO_METHODS, Invoice
from shop_bot.db.models.premium import PremiumPurchase
from shop_bot.db.models.room import Payout
from shop_bot.db.models.staff import StaffLedger, StaffMember
from shop_bot.repos.staff_ledger import GAME_GOODS, LedgerSpec
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.lifetime import utc_now

USD_MICROS = 1_000_000
CENT_MICROS = 10_000
BPS_SCALE = 10_000


def commission_of(net_usd_micros: int, rate_bps: int) -> int:
    """Rounded integer micro-dollar commission: half-up to avoid systematic truncation drift."""
    if net_usd_micros <= 0 or rate_bps <= 0:
        return 0
    return (net_usd_micros * rate_bps + BPS_SCALE // 2) // BPS_SCALE


def sale_net_micros(
    invoice: Invoice, stars_in_micros: int, crypto_fee_bps: int
) -> tuple[int, int, int]:
    """Returns (net_usd_micros, fee_bps_applied, stars_rate_micros_applied)."""
    if invoice.method == "stars" and invoice.stars > 0:
        return invoice.stars * stars_in_micros, 0, stars_in_micros
    if invoice.method in CRYPTO_METHODS and invoice.cents > 0:
        gross_micros = invoice.cents * CENT_MICROS
        net = (gross_micros * (BPS_SCALE - crypto_fee_bps) + BPS_SCALE // 2) // BPS_SCALE
        return net, crypto_fee_bps, 0
    return 0, 0, 0


async def _shared_device(uow: Uow, first_id: int, second_id: int) -> bool:
    """True if two accounts ever shared exact (ip_hash, ua_hash), even below LinkedGroup min."""
    mine = select(UserSignal.ip_hash, UserSignal.ua_hash).where(UserSignal.user_id == first_id)
    pairs = {(ip, ua) for ip, ua in (await uow.session.execute(mine)).all() if ip and ua}
    if not pairs:
        return False
    other = select(UserSignal.ip_hash, UserSignal.ua_hash).where(UserSignal.user_id == second_id)
    return any((ip, ua) in pairs for ip, ua in (await uow.session.execute(other)).all())


async def _review_flag(uow: Uow, staff: StaffMember, buyer_id: int) -> str:
    if staff.telegram_id is not None and buyer_id == staff.telegram_id:
        return "self_ref"
    user = await uow.users.get(buyer_id)
    if user is not None and user.banned:
        return "banned"
    in_linked = await uow.session.scalar(
        select(LinkedMember.user_id).where(LinkedMember.user_id == buyer_id).limit(1)
    )
    if in_linked is not None:
        return "linked"
    if staff.telegram_id is not None and await _shared_device(uow, buyer_id, staff.telegram_id):
        return "self_ref"
    return ""


async def _rates(uow: Uow) -> tuple[int, int, int]:
    stars_in = await uow.settings.get_int("staff_stars_in_micros")
    stars_out = await uow.settings.get_int("staff_stars_out_micros")
    crypto_fee = await uow.settings.get_int("staff_crypto_fee_bps")
    return stars_in, stars_out, crypto_fee


def _hold_until(staff: StaffMember, invoice: Invoice, moment: datetime) -> datetime | None:
    if invoice.method == "stars" and staff.stars_hold_days > 0:
        return moment + timedelta(days=staff.stars_hold_days)
    if invoice.method in CRYPTO_METHODS and staff.crypto_hold_hours > 0:
        return moment + timedelta(hours=staff.crypto_hold_hours)
    return None


async def _is_admin_buyer(uow: Uow, config: Settings | None, user_id: int) -> bool:
    if config is not None:
        return user_id in await admins.all_ids(uow, config)
    active_config = analytics.STATE.config
    env_admins = active_config.admin_ids if active_config is not None else frozenset()
    return user_id in env_admins or user_id in await uow.admins.ids()


async def record_sale(
    uow: Uow,
    invoice: Invoice,
    *,
    config: Settings | None = None,
    now: datetime | None = None,
) -> StaffLedger | None:
    """Appends a frozen commission row on invoice payment; idempotent on `invoice.id`."""
    if invoice.method == "promo" or (invoice.stars <= 0 and invoice.cents <= 0):
        return None
    if await _is_admin_buyer(uow, config, invoice.user_id):
        return None
    attr = await uow.staff.attribution(invoice.user_id)
    moment = invoice.paid_at or now or utc_now()
    if attr is None or (attr.expires_at is not None and moment > attr.expires_at):
        return None
    staff = await uow.staff.get(attr.staff_id)
    if staff is None or staff.status != "active":
        return None
    rate_bps = staff.rate_games_bps if invoice.kind in GAME_GOODS else staff.rate_shop_bps
    stars_in, _, crypto_fee = await _rates(uow)
    net_micros, fee_bps, stars_rate = sale_net_micros(invoice, stars_in, crypto_fee)
    comm = commission_of(net_micros, rate_bps)
    if comm <= 0:
        return None
    flag = await _review_flag(uow, staff, invoice.user_id)
    return await uow.staff_ledger.append(
        LedgerSpec(
            staff_id=staff.id,
            link_id=attr.link_id,
            buyer_id=invoice.user_id,
            event_type="sale",
            idempotency_key=f"sale:inv:{invoice.id}",
            invoice_id=invoice.id,
            goods_kind=invoice.kind,
            method=invoice.method,
            gross_stars=invoice.stars if invoice.method == "stars" else 0,
            gross_cents=invoice.cents if invoice.method in CRYPTO_METHODS else 0,
            fee_bps=fee_bps,
            rate_bps=rate_bps,
            stars_rate_micros=stars_rate,
            net_usd_micros=net_micros,
            commission_usd_micros=comm,
            hold_until=_hold_until(staff, invoice, moment),
            review_flag=flag,
            created_at=moment,
        )
    )


async def record_premium_refund(
    uow: Uow, purchase_id: int, now: datetime | None = None
) -> StaffLedger | None:
    """Reverses commission when an oversold/undelivered premium purchase is refunded manually."""
    purchase = await uow.session.get(PremiumPurchase, purchase_id)
    if purchase is None or purchase.invoice_id is None:
        return None
    return await record_invoice_refund(
        uow, purchase.invoice_id, now, note="возврат премиум-выпуска"
    )


async def record_invoice_refund(
    uow: Uow, invoice_id: int, now: datetime | None = None, *, note: str = ""
) -> StaffLedger | None:
    """Reverses the exact commission of `invoice_id` (Stars refund or oversold CryptoBot)."""
    sale = await uow.staff_ledger.sale_for_invoice(invoice_id)
    if sale is None or sale.review_state == "rejected":
        return None
    moment = now or utc_now()
    # If the sale is still inside its hold window, cancel it inside pending without dipping available.
    in_hold = sale.hold_until is not None and sale.hold_until > moment
    hold_until = sale.hold_until if in_hold else None
    if sale.review_flag and sale.review_state == "":
        await uow.staff_ledger.mark_review_state(sale.id, "rejected")
    return await uow.staff_ledger.append(
        LedgerSpec(
            staff_id=sale.staff_id,
            link_id=sale.link_id,
            buyer_id=sale.buyer_id,
            event_type="refund",
            idempotency_key=f"refund:inv:{invoice_id}",
            invoice_id=invoice_id,
            parent_entry_id=sale.id,
            goods_kind=sale.goods_kind,
            method=sale.method,
            gross_stars=-sale.gross_stars,
            gross_cents=-sale.gross_cents,
            fee_bps=sale.fee_bps,
            rate_bps=sale.rate_bps,
            stars_rate_micros=sale.stars_rate_micros,
            net_usd_micros=-sale.net_usd_micros,
            commission_usd_micros=-sale.commission_usd_micros,
            hold_until=hold_until,
            review_flag=sale.review_flag,
            review_state="rejected" if (sale.review_flag and sale.review_state == "") else "",
            note=note,
            created_at=moment,
        )
    )


async def record_game_payout(
    uow: Uow, payout: Payout, now: datetime | None = None
) -> StaffLedger | None:
    """Deducts a sent game payout at `stars_out` rate, capped at that buyer's game deposits."""
    if payout.amount <= 0 or payout.held_at is not None:
        return None
    attr = await uow.staff.attribution(payout.user_id)
    if attr is None:
        return None
    staff = await uow.staff.get(attr.staff_id)
    if staff is None or not staff.deduct_payouts or staff.rate_games_bps <= 0:
        return None
    net_headroom, comm_headroom = await uow.staff_ledger.buyer_game_headroom(
        staff.id, payout.user_id
    )
    if net_headroom <= 0 or comm_headroom <= 0:
        return None
    _, stars_out, _ = await _rates(uow)
    raw_net = payout.amount * stars_out
    deduct_net = min(raw_net, net_headroom)
    deduct_comm = min(commission_of(deduct_net, staff.rate_games_bps), comm_headroom)
    if deduct_comm <= 0:
        return None
    return await uow.staff_ledger.append(
        LedgerSpec(
            staff_id=staff.id,
            link_id=attr.link_id,
            buyer_id=payout.user_id,
            event_type="payout_deduct",
            idempotency_key=f"payout:{payout.id}",
            payout_id=payout.id,
            goods_kind="game_stars",
            method="payout",
            gross_stars=-payout.amount,
            rate_bps=staff.rate_games_bps,
            stars_rate_micros=stars_out,
            net_usd_micros=-deduct_net,
            commission_usd_micros=-deduct_comm,
            created_at=now or utc_now(),
        )
    )

"""Exact micro-dollar payroll accounting, holds, antifraud flagging, refunds, and game payouts."""

from datetime import datetime, timedelta

from sqlalchemy import select

from shop_bot.config import Settings
from shop_bot.db.models.antifraud import LinkedGroup, LinkedMember, UserSignal
from shop_bot.db.models.invoices import CRYPTO_METHODS, Invoice
from shop_bot.db.models.premium import PremiumPurchase
from shop_bot.db.models.shop import User
from shop_bot.db.models.staff import StaffLedger, StaffMember
from shop_bot.repos.linked import DIFFERENT
from shop_bot.repos.staff_ledger import GAME_GOODS, LedgerSpec
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.lifetime import utc_now
from shop_bot.services.staff.game_reconcile import (
    reconcile_game_payouts,
    record_game_payout,
)

__all__ = [
    "BPS_SCALE",
    "CENT_MICROS",
    "USD_MICROS",
    "commission_of",
    "reconcile_game_payouts",
    "record_game_payout",
    "record_invoice_refund",
    "record_premium_refund",
    "record_sale",
    "review_flag_for",
    "sale_net_micros",
]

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


async def review_flag_for(uow: Uow, staff: StaffMember, buyer_id: int) -> str:
    """Checks self-ref, ban, active (non-DIFFERENT) linked group, and shared device with staff."""
    if staff.telegram_id is not None and buyer_id == staff.telegram_id:
        return "self_ref"
    user = await uow.session.scalar(
        select(User).where(User.id == buyer_id).execution_options(populate_existing=True)
    )
    if user is not None and user.banned:
        return "banned"
    in_linked = await uow.session.scalar(
        select(LinkedMember.user_id)
        .join(LinkedGroup, LinkedGroup.id == LinkedMember.group_id)
        .where(LinkedMember.user_id == buyer_id, LinkedGroup.verdict != DIFFERENT)
        .limit(1)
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
    return user_id in await uow.admins.ids()


async def record_sale(
    uow: Uow,
    invoice: Invoice,
    *,
    config: Settings | None = None,
    now: datetime | None = None,
) -> StaffLedger | None:
    """Appends a frozen sale row on invoice payment (even at 0% rate); idempotent on invoice.id."""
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
    if net_micros <= 0:
        return None
    comm = commission_of(net_micros, rate_bps)
    flag = await review_flag_for(uow, staff, invoice.user_id) if comm > 0 else ""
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
            hold_until=_hold_until(staff, invoice, moment) if comm > 0 else None,
            review_flag=flag,
            created_at=moment,
        )
    )


async def record_invoice_refund(
    uow: Uow, invoice_id: int, now: datetime | None = None, *, note: str = ""
) -> StaffLedger | None:
    """Reverses the exact commission of `invoice_id` and reconciles any game payout deductions."""
    sale = await uow.staff_ledger.sale_for_invoice(invoice_id)
    if sale is None or sale.review_state == "rejected":
        return None
    moment = now or utc_now()
    in_hold = sale.hold_until is not None and sale.hold_until > moment
    hold_until = sale.hold_until if in_hold else None
    pending_review = bool(sale.review_flag and sale.review_state == "")
    if pending_review:
        await uow.staff_ledger.mark_review_state(sale.id, "rejected")
        rev_state = "rejected"
    elif sale.review_flag and sale.review_state == "approved":
        rev_state = "approved"
    else:
        rev_state = ""
    entry = await uow.staff_ledger.append(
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
            review_state=rev_state,
            note=note,
            created_at=moment,
        )
    )
    if entry is not None and sale.goods_kind in GAME_GOODS and sale.buyer_id is not None:
        await reconcile_game_payouts(
            uow, sale.staff_id, sale.buyer_id, f"ref:{invoice_id}", now=moment
        )
    return entry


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

"""Unit tests for staff payroll accounting: asymmetric FX, holds, refunds, payouts, antifraud."""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.antifraud import LinkedMember, UserSignal
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.premium import PremiumOffer, PremiumPurchase
from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import User
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.staff.accounting import (
    USD_MICROS,
    commission_of,
    record_game_payout,
    record_invoice_refund,
    record_premium_refund,
    record_sale,
)
from shop_bot.services.staff.attribution import attribute_entry
from shop_bot.services.staff.payouts import manual_adjust, pay_salary, resolve_review

T0 = datetime(2026, 12, 1, 12, 0, 0)
BUYER = 5001


async def _setup_staff(
    uow: Uow,
    *,
    shop_bps: int = 5000,
    games_bps: int = 2000,
    stars_hold: int = 22,
    crypto_hold: int = 24,
    window_days: int | None = None,
    tg_id: int | None = None,
):
    staff = await uow.staff.create(
        "Иван", rate_shop_bps=shop_bps, rate_games_bps=games_bps, telegram_id=tg_id
    )
    staff.stars_hold_days = stars_hold
    staff.crypto_hold_hours = crypto_hold
    staff.window_days = window_days
    link = await uow.staff.create_link(staff.id, "ivan_tt", "TikTok")
    uow.add(User(id=BUYER, username="buyer", first_name="Buyer"))
    await uow.flush()
    await attribute_entry(uow, BUYER, "ivan_tt", is_new_user=True, channel="bot", now=T0)
    return staff, link


def _invoice(
    user_id: int = BUYER,
    *,
    kind: str = "video",
    method: str = "stars",
    stars: int = 100,
    cents: int = 0,
    paid_at: datetime = T0,
) -> Invoice:
    return Invoice(
        user_id=user_id,
        kind=kind,
        item=1,
        method=method,
        status="paid",
        stars=stars,
        cents=cents,
        paid_at=paid_at,
    )


def test_commission_half_up_rounding() -> None:
    assert commission_of(1_000_000, 10_000) == 1_000_000
    assert commission_of(325_000, 1_500) == 48_750
    assert commission_of(0, 5_000) == 0
    assert commission_of(1_000_000, 0) == 0


async def test_stars_and_crypto_sale_holds_and_refunds(uow: Uow) -> None:
    staff, _ = await _setup_staff(uow, shop_bps=10_000, stars_hold=22, crypto_hold=24)
    inv_s = _invoice(method="stars", stars=100, paid_at=T0)
    inv_c = _invoice(method="cryptobot", stars=0, cents=1000, paid_at=T0)
    uow.add(inv_s)
    uow.add(inv_c)
    await uow.flush()
    e_s = await record_sale(uow, inv_s, now=T0)
    e_c = await record_sale(uow, inv_c, now=T0)
    assert e_s is not None and e_s.commission_usd_micros == 1_300_000
    assert e_c is not None and e_c.commission_usd_micros == 9_700_000
    assert await record_sale(uow, inv_s, now=T0) is None
    b_now = await uow.staff_ledger.balances(staff.id, T0 + timedelta(hours=1))
    assert (b_now.available_micros, b_now.pending_micros) == (0, 11_000_000)
    b_day2 = await uow.staff_ledger.balances(staff.id, T0 + timedelta(hours=25))
    assert (b_day2.available_micros, b_day2.pending_micros) == (9_700_000, 1_300_000)
    # In-hold refund cancels inside pending without dipping available.
    await record_invoice_refund(uow, inv_s.id, T0 + timedelta(days=5), note="stars ref")
    assert await record_invoice_refund(uow, inv_s.id, T0 + timedelta(days=5)) is None
    b_after = await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=6))
    assert (b_after.available_micros, b_after.pending_micros) == (9_700_000, 0)
    # Post-hold payout + late refund carries negative balance forward.
    await pay_salary(uow, staff.id, 9_700_000, "USDT", now=T0 + timedelta(days=6))
    await record_invoice_refund(uow, inv_c.id, T0 + timedelta(days=10), note="manual ref")
    b_neg = await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=10))
    assert (b_neg.available_micros, b_neg.paid_out_micros) == (-9_700_000, 9_700_000)


async def test_game_payout_uses_asymmetric_rate_and_caps_at_deposits(uow: Uow) -> None:
    staff, _ = await _setup_staff(uow, games_bps=5000, stars_hold=0)
    inv = _invoice(kind="game_tries", method="stars", stars=100, paid_at=T0)
    uow.add(inv)
    await uow.flush()
    await record_sale(uow, inv, now=T0)  # net $1.30, comm $0.65
    p1 = Payout(
        user_id=BUYER, amount=50, request_id="r1", status="sent", sent_at=T0 + timedelta(minutes=1)
    )
    uow.add(p1)
    await uow.flush()
    d1 = await record_game_payout(uow, p1, now=T0 + timedelta(minutes=1))
    assert d1 is not None and d1.net_usd_micros == -750_000 and d1.commission_usd_micros == -375_000
    # Second huge payout (from free spins) is capped at remaining headroom ($1.30 - $0.75 = $0.55).
    p2 = Payout(
        user_id=BUYER, amount=500, request_id="r2", status="sent", sent_at=T0 + timedelta(minutes=2)
    )
    uow.add(p2)
    await uow.flush()
    d2 = await record_game_payout(uow, p2, now=T0 + timedelta(minutes=2))
    assert d2 is not None and d2.net_usd_micros == -550_000 and d2.commission_usd_micros == -275_000
    bal = await uow.staff_ledger.balances(staff.id, T0 + timedelta(minutes=3))
    assert bal.available_micros == 0


async def test_premium_refund_and_ignored_sales(uow: Uow) -> None:
    staff, _ = await _setup_staff(uow, shop_bps=5000, window_days=7, crypto_hold=0)
    promo_inv = _invoice(method="promo", stars=0, cents=0, paid_at=T0)
    late_inv = _invoice(method="cryptobot", cents=500, paid_at=T0 + timedelta(days=8))
    prem_inv = _invoice(kind="premium", method="cryptobot", cents=1000, paid_at=T0)
    for i in (promo_inv, late_inv, prem_inv):
        uow.add(i)
    await uow.flush()
    assert await record_sale(uow, promo_inv, now=T0) is None
    assert await record_sale(uow, late_inv, now=T0 + timedelta(days=8)) is None
    sale = await record_sale(uow, prem_inv, now=T0)
    assert sale is not None
    vlink = VideoLink(url="https://example.com/prem1", file_id="f1")
    uow.add(vlink)
    await uow.flush()
    offer = PremiumOffer(
        link_id=vlink.id,
        name="VIP",
        price_stars=100,
        price_cents=1000,
        stock_total=1,
        status="on_sale",
    )
    uow.add(offer)
    await uow.flush()
    purchase = PremiumPurchase(
        offer_id=offer.id,
        user_id=BUYER,
        invoice_id=prem_inv.id,
        status="refund_due",
    )
    uow.add(purchase)
    await uow.flush()
    rev = await record_premium_refund(uow, purchase.id, now=T0)
    assert rev is not None and rev.commission_usd_micros == -sale.commission_usd_micros
    assert (await uow.staff_ledger.balances(staff.id, T0)).available_micros == 0


async def test_antifraud_flags_review_approve_and_reject(uow: Uow) -> None:
    staff, _ = await _setup_staff(uow, shop_bps=5000, stars_hold=0, tg_id=9001)
    uow.add(User(id=9001, first_name="Staff"))
    uow.add(User(id=5002, first_name="Banned", banned=True))
    uow.add(User(id=5003, first_name="Linked"))
    uow.add(UserSignal(user_id=9001, ip_hash="ip1", ua_hash="ua1", seen_at=T0))
    uow.add(UserSignal(user_id=BUYER, ip_hash="ip1", ua_hash="ua1", seen_at=T0))
    await uow.flush()
    group_id = await uow.linked.add_group(("ip2", "ua2"), [5003])
    assert group_id > 0
    for uid in (5002, 5003):
        await attribute_entry(uow, uid, "ivan_tt", is_new_user=True, channel="bot", now=T0)
    inv_self = _invoice(user_id=BUYER, method="stars", stars=100, paid_at=T0)
    inv_ban = _invoice(user_id=5002, method="stars", stars=100, paid_at=T0)
    inv_lnk = _invoice(user_id=5003, method="stars", stars=100, paid_at=T0)
    for i in (inv_self, inv_ban, inv_lnk):
        uow.add(i)
    await uow.flush()
    e_self = await record_sale(uow, inv_self, now=T0)
    e_ban = await record_sale(uow, inv_ban, now=T0)
    e_lnk = await record_sale(uow, inv_lnk, now=T0)
    assert e_self and e_self.review_flag == "self_ref"
    assert e_ban and e_ban.review_flag == "banned"
    assert e_lnk and e_lnk.review_flag == "linked"
    bal = await uow.staff_ledger.balances(staff.id, T0)
    assert bal.available_micros == 0 and bal.flagged_micros == 1_950_000
    assert await resolve_review(uow, e_self.id, approve=True, now=T0)
    assert await resolve_review(uow, e_ban.id, approve=False, now=T0)
    assert not await resolve_review(uow, e_ban.id, approve=True, now=T0)
    bal2 = await uow.staff_ledger.balances(staff.id, T0)
    assert bal2.available_micros == 650_000 and bal2.flagged_micros == 650_000
    assert await uow.session.get(LinkedMember, (group_id, 5003)) is not None


async def test_manual_adjust_payout_guards_and_never_deleted_trigger(
    sessionmaker: async_sessionmaker,
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        staff, _ = await _setup_staff(uow, shop_bps=5000)
        await manual_adjust(uow, staff.id, 2 * USD_MICROS, "bonus", now=T0)
        with pytest.raises(Notice):
            await pay_salary(uow, staff.id, 3 * USD_MICROS, now=T0)
        with pytest.raises(Notice):
            await pay_salary(uow, staff.id, 0, now=T0)
        with pytest.raises(Notice):
            await manual_adjust(uow, staff.id, 0, "nope", now=T0)
        await pay_salary(uow, staff.id, USD_MICROS, "part", now=T0)
        await uow.commit()
    async with sessionmaker() as session:
        with pytest.raises(IntegrityError, match="staff_ledger are never deleted"):
            await session.execute(text("DELETE FROM staff_ledger"))
        with pytest.raises(IntegrityError, match="staff_ledger financial columns are immutable"):
            await session.execute(text("UPDATE staff_ledger SET commission_usd_micros = 999999"))

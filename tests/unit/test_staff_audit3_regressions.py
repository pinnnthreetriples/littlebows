"""Regression tests for PR #702 audit #3: buckets, merge race, toggle policy, 0% cap, guest."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.staff_view import staff_card_panel
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests
from shop_bot.services.errors import Notice
from shop_bot.services.staff.accounting import (
    record_game_payout,
    record_invoice_refund,
    record_sale,
)
from shop_bot.services.staff.attribution import attribute_entry
from shop_bot.services.staff.payouts import pay_salary, resolve_review
from shop_bot.services.staff.reports import build_report

T0 = datetime(2026, 12, 1, 12, 0, 0)
TZ = ZoneInfo("Europe/Moscow")


def _inv(
    uid: int,
    *,
    method: str = "stars",
    stars: int = 1000,
    cents: int = 0,
    at: datetime = T0,
    status: str = "paid",
    ext_id: str | None = None,
) -> Invoice:
    return Invoice(
        user_id=uid,
        kind="game_tries",
        item=1,
        method=method,
        status=status,
        stars=stars,
        cents=cents,
        paid_at=at if status == "paid" else None,
        external_id=ext_id,
    )


async def test_no_overpayment_after_approval_and_refund(uow: Uow) -> None:
    """P1.1A: Stars(22d) -> banned Crypto($10) -> Payout(500) -> Approve -> Refund Stars => $1.10."""
    staff = await uow.staff.create("S1A", rate_games_bps=5000)
    await uow.staff.create_link(staff.id, "s1a_link")
    uow.add(User(id=8101, first_name="P1A"))
    await uow.flush()
    await attribute_entry(uow, 8101, "s1a_link", is_new_user=True, channel="bot", now=T0)
    inv1 = _inv(8101, stars=1000, at=T0)
    uow.add(inv1)
    await uow.flush()
    await record_sale(uow, inv1, now=T0)
    user = await uow.users.get(8101)
    assert user is not None
    user.banned = True
    inv2 = _inv(8101, method="cryptobot", stars=0, cents=1000, at=T0 + timedelta(days=1))
    uow.add(inv2)
    await uow.flush()
    sale2 = await record_sale(uow, inv2, now=T0 + timedelta(days=1))
    assert sale2 is not None and sale2.review_flag == "banned"
    user.banned = False
    p1 = Payout(
        user_id=8101, amount=500, request_id="a3p1", status="sent", sent_at=T0 + timedelta(days=3)
    )
    uow.add(p1)
    await uow.flush()
    await record_game_payout(uow, p1, now=T0 + timedelta(days=3))
    assert await resolve_review(uow, sale2.id, approve=True, now=T0 + timedelta(days=4))
    b4 = await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=4))
    assert (b4.available_micros, b4.pending_micros) == (1_100_000, 6_500_000)
    await record_invoice_refund(uow, inv1.id, now=T0 + timedelta(days=5))
    b5 = await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=5))
    assert (b5.available_micros, b5.pending_micros) == (1_100_000, 0)
    with pytest.raises(Notice):
        await pay_salary(uow, staff.id, 4_850_000, "overpay", now=T0 + timedelta(days=5))
    b23 = await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=23))
    assert (b23.available_micros, b23.pending_micros) == (1_100_000, 0)
    assert await record_game_payout(uow, p1, now=T0 + timedelta(days=23)) is None


async def test_no_negative_bucket_between_two_holds(uow: Uow) -> None:
    """P1.1B: Two Stars holds (Day 0 & Day 5) + 1000-Star payout on Day 6 never dips < $0 on Day 23."""
    staff = await uow.staff.create("S1B", rate_games_bps=5000)
    await uow.staff.create_link(staff.id, "s1b_link")
    uow.add(User(id=8102, first_name="P1B"))
    await uow.flush()
    await attribute_entry(uow, 8102, "s1b_link", is_new_user=True, channel="bot", now=T0)
    inv1, inv2 = _inv(8102, stars=1000, at=T0), _inv(8102, stars=1000, at=T0 + timedelta(days=5))
    uow.add(inv1)
    uow.add(inv2)
    await uow.flush()
    await record_sale(uow, inv1, now=T0)
    await record_sale(uow, inv2, now=T0 + timedelta(days=5))
    p1 = Payout(
        user_id=8102, amount=1000, request_id="a3p2", status="sent", sent_at=T0 + timedelta(days=6)
    )
    uow.add(p1)
    await uow.flush()
    await record_game_payout(uow, p1, now=T0 + timedelta(days=6))
    b23 = await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=23))
    assert (b23.available_micros, b23.pending_micros) == (0, 5_500_000)
    b28 = await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=28))
    assert (b28.available_micros, b28.pending_micros) == (5_500_000, 0)


async def test_disable_deduction_then_refund_and_reenable_policy(uow: Uow) -> None:
    """P1.3: Disabling deducts still releases on refund; re-enabling never charges old payouts."""
    staff = await uow.staff.create("S3", rate_games_bps=5000)
    await uow.staff.create_link(staff.id, "s3_pol")
    for uid in (8301, 8302):
        uow.add(User(id=uid, first_name=f"P{uid}"))
    await uow.flush()
    for uid in (8301, 8302):
        await attribute_entry(uow, uid, "s3_pol", is_new_user=True, channel="bot", now=T0)
    # A) Sale -> Payout -> disable deduct_payouts -> Refund => $0.00.
    inv_a = _inv(8301, stars=1000, at=T0)
    uow.add(inv_a)
    await uow.flush()
    await record_sale(uow, inv_a, now=T0)
    pa = Payout(
        user_id=8301, amount=500, request_id="a3pa", status="sent", sent_at=T0 + timedelta(days=1)
    )
    uow.add(pa)
    await uow.flush()
    await record_game_payout(uow, pa, now=T0 + timedelta(days=1))
    staff.deduct_payouts = False
    await record_invoice_refund(uow, inv_a.id, now=T0 + timedelta(days=2))
    ba = await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=30))
    assert (ba.available_micros, ba.pending_micros) == (0, 0)
    # B) Disabled -> Payout 500 -> Enable -> Payout 100 => $6.50 - $0.75 = $5.75 (not $2.00).
    inv_b = _inv(8302, stars=1000, at=T0)
    uow.add(inv_b)
    await uow.flush()
    await record_sale(uow, inv_b, now=T0)
    pb1 = Payout(
        user_id=8302, amount=500, request_id="a3pb1", status="sent", sent_at=T0 + timedelta(days=1)
    )
    uow.add(pb1)
    await uow.flush()
    await record_game_payout(uow, pb1, now=T0 + timedelta(days=1))
    staff.deduct_payouts = True
    pb2 = Payout(
        user_id=8302, amount=100, request_id="a3pb2", status="sent", sent_at=T0 + timedelta(days=2)
    )
    uow.add(pb2)
    await uow.flush()
    await record_game_payout(uow, pb2, now=T0 + timedelta(days=2))
    bb = await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=30))
    assert bb.available_micros == 5_750_000


async def test_zero_rate_does_not_reuse_spent_deposit(uow: Uow) -> None:
    """Rule #4: 0% deposit ($13) consumed by $15 payout never dilutes later 50% deposit ($13)."""
    staff = await uow.staff.create("S4", rate_games_bps=0)
    staff.stars_hold_days = 0
    await uow.staff.create_link(staff.id, "s4_zero")
    uow.add(User(id=8401, first_name="ZeroP"))
    await uow.flush()
    await attribute_entry(uow, 8401, "s4_zero", is_new_user=True, channel="bot", now=T0)
    inv1 = _inv(8401, stars=1000, at=T0)
    uow.add(inv1)
    await uow.flush()
    await record_sale(uow, inv1, now=T0)
    p1 = Payout(
        user_id=8401,
        amount=1000,
        request_id="a3z1",
        status="sent",
        sent_at=T0 + timedelta(minutes=1),
    )
    uow.add(p1)
    await uow.flush()
    await record_game_payout(uow, p1, now=T0 + timedelta(minutes=1))
    staff.rate_games_bps = 5000
    inv2 = _inv(8401, stars=1000, at=T0 + timedelta(minutes=2))
    uow.add(inv2)
    await uow.flush()
    await record_sale(uow, inv2, now=T0 + timedelta(minutes=2))
    p2 = Payout(
        user_id=8401,
        amount=500,
        request_id="a3z2",
        status="sent",
        sent_at=T0 + timedelta(minutes=3),
    )
    uow.add(p2)
    await uow.flush()
    await record_game_payout(uow, p2, now=T0 + timedelta(minutes=3))
    mon = await uow.staff_reports.period_money(staff_id=staff.id)
    bal = await uow.staff_ledger.balances(staff.id, T0 + timedelta(minutes=5))
    assert mon.net_usd_micros == 5_500_000 and bal.available_micros == 2_750_000


async def test_approved_guest_deposit_counts_for_payout_and_goods_report(uow: Uow) -> None:
    """Rule #5 + P2 goods report: Approved guest_existing deducts payout; goods uses game_payout."""
    s1 = await uow.staff.create("S5A", rate_games_bps=5000)
    s2 = await uow.staff.create("S5B", rate_games_bps=5000)
    s1.crypto_hold_hours = s2.crypto_hold_hours = 0
    await uow.staff.create_link(s1.id, "s5a_web")
    await uow.staff.create_link(s2.id, "s5b_web")
    g1 = await web_guests.new_guest(uow, ref_code="s5a_web")
    uow.add(User(id=8501, first_name="OrgUser"))
    inv1 = _inv(g1, method="cryptobot", stars=0, cents=1000, at=T0)
    uow.add(inv1)
    await uow.flush()
    sale1 = await record_sale(uow, inv1, now=T0)
    assert sale1 is not None
    assert await web_guests.merge(uow, g1, 8501, user_is_new=False) is web_guests.Merged.MOVED
    assert await resolve_review(uow, sale1.id, approve=True, now=T0 + timedelta(minutes=1))
    p1 = Payout(
        user_id=8501,
        amount=500,
        request_id="a3g1",
        status="sent",
        sent_at=T0 + timedelta(minutes=2),
    )
    uow.add(p1)
    await uow.flush()
    await record_game_payout(uow, p1, now=T0 + timedelta(minutes=2))
    assert (
        await uow.staff_ledger.balances(s1.id, T0 + timedelta(hours=1))
    ).available_micros == 1_100_000
    # Future organic purchase still does not attribute to s1.
    inv_org = _inv(8501, stars=1000, at=T0 + timedelta(minutes=5))
    uow.add(inv_org)
    await uow.flush()
    assert await record_sale(uow, inv_org, now=T0 + timedelta(minutes=5)) is None
    # Goods report shows game_tries + game_payout, NEVER game_stars.
    rep = await build_report(uow, s1, "all", T0 + timedelta(hours=1), TZ)
    assert (
        "game_tries" in rep.by_goods
        and "game_payout" in rep.by_goods
        and "game_stars" not in rep.by_goods
    )
    card = staff_card_panel(rep, "all", 1)
    assert "Выводы игр" in card.text and "Звёзды игр" not in card.text
    # Multi-staff merged guest: a second payout splits ONCE globally across s1 + s2.
    g2 = await web_guests.new_guest(uow, ref_code="s5b_web")
    inv2 = _inv(g2, method="cryptobot", stars=0, cents=1000, at=T0 + timedelta(minutes=6))
    uow.add(inv2)
    await uow.flush()
    sale2 = await record_sale(uow, inv2, now=T0 + timedelta(minutes=6))
    assert sale2 is not None
    assert await web_guests.merge(uow, g2, 8501, user_is_new=False) is web_guests.Merged.MOVED
    assert await resolve_review(uow, sale2.id, approve=True, now=T0 + timedelta(minutes=7))
    p2 = Payout(
        user_id=8501,
        amount=200,
        request_id="a3g2",
        status="sent",
        sent_at=T0 + timedelta(minutes=8),
    )
    uow.add(p2)
    await uow.flush()
    await record_game_payout(uow, p2, now=T0 + timedelta(minutes=8))
    b1 = (await uow.staff_ledger.balances(s1.id, T0 + timedelta(hours=1))).available_micros
    b2 = (await uow.staff_ledger.balances(s2.id, T0 + timedelta(hours=1))).available_micros
    assert b1 + b2 == 4_850_000 + 4_850_000 - 3_750_000 - 1_500_000

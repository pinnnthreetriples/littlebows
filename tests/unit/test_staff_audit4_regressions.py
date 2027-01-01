"""Unit regression tests for PR #702 audit #4: policy snapshots, order invariance, links, replay."""

import sqlite3
from contextlib import closing
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import User
from shop_bot.repos.staff_ledger import LedgerSpec
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests
from shop_bot.services.staff.accounting import (
    record_game_payout,
    record_invoice_refund,
    record_sale,
)
from shop_bot.services.staff.attribution import attribute_entry
from shop_bot.services.staff.payouts import resolve_review
from shop_bot.services.staff.reports import build_report

T0 = datetime(2026, 12, 1, 12, 0, 0)
TZ = ZoneInfo("Europe/Moscow")


def _inv(uid: int, *, cents: int = 1000, stars: int = 0, at: datetime = T0) -> Invoice:
    return Invoice(
        user_id=uid,
        kind="game_tries",
        item=1,
        method="cryptobot" if cents else "stars",
        status="paid",
        stars=stars,
        cents=cents,
        paid_at=at,
    )


@pytest.mark.parametrize("when", ["before", "between", "after"])
@pytest.mark.parametrize("swap", [False, True])
async def test_two_staff_approval_order_invariance(uow: Uow, when: str, swap: bool) -> None:
    """P1.1: Approving guest_existing before/between/after two payouts yields identical $0.35 each."""
    s_first = await uow.staff.create("First", rate_games_bps=5000)
    s_second = await uow.staff.create("Second", rate_games_bps=5000)
    s_a, s_b = (s_second, s_first) if swap else (s_first, s_second)
    s_a.crypto_hold_hours = s_b.crypto_hold_hours = 0
    await uow.staff.create_link(s_a.id, "link_a")
    await uow.staff.create_link(s_b.id, "link_b")
    uow.add(User(id=9101, first_name="BuyerA"))
    await uow.flush()
    await attribute_entry(uow, 9101, "link_a", is_new_user=True, channel="bot", now=T0)
    inv_a = _inv(9101, cents=1000, at=T0)
    uow.add(inv_a)
    await uow.flush()
    await record_sale(uow, inv_a, now=T0)
    guest_b = await web_guests.new_guest(uow, ref_code="link_b")
    inv_b = _inv(guest_b, cents=1000, at=T0 + timedelta(minutes=1))
    uow.add(inv_b)
    await uow.flush()
    sale_b = await record_sale(uow, inv_b, now=T0 + timedelta(minutes=1))
    assert sale_b is not None
    assert await web_guests.merge(uow, guest_b, 9101, user_is_new=False) is web_guests.Merged.MOVED
    if when == "before":
        assert await resolve_review(uow, sale_b.id, approve=True, now=T0 + timedelta(minutes=2))
    p1 = Payout(
        user_id=9101, amount=800, request_id="m1", status="sent", sent_at=T0 + timedelta(minutes=3)
    )
    uow.add(p1)
    await uow.flush()
    await record_game_payout(uow, p1, now=T0 + timedelta(minutes=3))
    if when == "between":
        assert await resolve_review(uow, sale_b.id, approve=True, now=T0 + timedelta(minutes=4))
    p2 = Payout(
        user_id=9101, amount=400, request_id="m2", status="sent", sent_at=T0 + timedelta(minutes=5)
    )
    uow.add(p2)
    await uow.flush()
    await record_game_payout(uow, p2, now=T0 + timedelta(minutes=5))
    if when == "after":
        assert await resolve_review(uow, sale_b.id, approve=True, now=T0 + timedelta(minutes=6))
    ba = await uow.staff_ledger.balances(s_a.id, T0 + timedelta(days=5))
    bb = await uow.staff_ledger.balances(s_b.id, T0 + timedelta(days=5))
    assert (ba.available_micros, bb.available_micros) == (350_000, 350_000)


async def test_two_staff_different_rates_fx_change_toggle_and_refund(uow: Uow) -> None:
    """P1.1 acceptance: Different rates, FX change, toggle, and refund stay order-independent."""
    s_a = await uow.staff.create("A50", rate_games_bps=5000)
    s_b = await uow.staff.create("B20", rate_games_bps=2000)
    s_a.crypto_hold_hours = s_b.crypto_hold_hours = 0
    await uow.staff.create_link(s_a.id, "a50")
    await uow.staff.create_link(s_b.id, "b20")
    uow.add(User(id=9102, first_name="DiffR"))
    await uow.flush()
    await attribute_entry(uow, 9102, "a50", is_new_user=True, channel="bot", now=T0)
    inv_a = _inv(9102, cents=1000, at=T0)
    uow.add(inv_a)
    await uow.flush()
    await record_sale(uow, inv_a, now=T0)
    g_b = await web_guests.new_guest(uow, ref_code="b20")
    inv_b = _inv(g_b, cents=1000, at=T0 + timedelta(minutes=1))
    uow.add(inv_b)
    await uow.flush()
    sale_b = await record_sale(uow, inv_b, now=T0 + timedelta(minutes=1))
    assert sale_b is not None
    assert await web_guests.merge(uow, g_b, 9102, user_is_new=False) is web_guests.Merged.MOVED
    p1 = Payout(
        user_id=9102, amount=800, request_id="dr1", status="sent", sent_at=T0 + timedelta(minutes=2)
    )
    uow.add(p1)
    await uow.flush()
    await record_game_payout(uow, p1, now=T0 + timedelta(minutes=2))
    # Change FX & toggle s_a deduct_payouts off before p2.
    await uow.settings.set("staff_stars_out_micros", "20000")
    s_a.deduct_payouts = False
    p2 = Payout(
        user_id=9102, amount=100, request_id="dr2", status="sent", sent_at=T0 + timedelta(minutes=3)
    )
    uow.add(p2)
    await uow.flush()
    await record_game_payout(uow, p2, now=T0 + timedelta(minutes=3))
    assert await resolve_review(uow, sale_b.id, approve=True, now=T0 + timedelta(minutes=4))
    # p1 ($12 at 15k) split 50/50 -> $6 A ($3 comm), $6 B ($1.20 comm).
    # p2 ($2 at 20k) only applies to B -> $2 B ($0.40 comm).
    # Remaining: A = $4.85 - $3.00 = $1.85; B = $1.94 - $1.20 - $0.40 = $0.34.
    ba = await uow.staff_ledger.balances(s_a.id, T0 + timedelta(days=5))
    bb = await uow.staff_ledger.balances(s_b.id, T0 + timedelta(days=5))
    assert (ba.available_micros, bb.available_micros) == (1_850_000, 340_000)
    # Refunding inv_b shifts full p1 ($9.70 cap) onto A ($0 left) and zeros B ($0 left).
    await record_invoice_refund(uow, inv_b.id, now=T0 + timedelta(minutes=5))
    ba2 = await uow.staff_ledger.balances(s_a.id, T0 + timedelta(days=5))
    bb2 = await uow.staff_ledger.balances(s_b.id, T0 + timedelta(days=5))
    assert (ba2.available_micros, bb2.available_micros) == (0, 0)


async def test_replay_after_reenabling_deducts_and_legacy_fallback(uow: Uow) -> None:
    """Risk #4: Direct replay after enabling deduct_payouts stays $4.85; legacy rows still work."""
    staff = await uow.staff.create("ReplayS", rate_games_bps=5000)
    staff.crypto_hold_hours = 0
    staff.deduct_payouts = False
    await uow.staff.create_link(staff.id, "rep_link")
    uow.add(User(id=9201, first_name="RepBuyer"))
    await uow.flush()
    await attribute_entry(uow, 9201, "rep_link", is_new_user=True, channel="bot", now=T0)
    inv = _inv(9201, cents=1000, at=T0)
    uow.add(inv)
    await uow.flush()
    await record_sale(uow, inv, now=T0)
    p1 = Payout(
        user_id=9201,
        amount=500,
        request_id="rep1",
        status="sent",
        sent_at=T0 + timedelta(minutes=1),
    )
    uow.add(p1)
    await uow.flush()
    await record_game_payout(uow, p1, now=T0 + timedelta(minutes=1))
    staff.deduct_payouts = True
    # Direct replay of already-sent payout MUST respect frozen deduct=False!
    await record_game_payout(uow, p1, now=T0 + timedelta(minutes=2))
    bal = await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=2))
    assert bal.available_micros == 4_850_000
    # Legacy row without staff_payout_policies still releases cleanly on refund.
    uow.add(User(id=9202, first_name="LegBuyer"))
    await uow.flush()
    await attribute_entry(uow, 9202, "rep_link", is_new_user=True, channel="bot", now=T0)
    inv2 = _inv(9202, cents=1000, at=T0)
    uow.add(inv2)
    await uow.flush()
    sale2 = await record_sale(uow, inv2, now=T0)
    assert sale2 is not None
    p_leg = Payout(
        user_id=9202,
        amount=500,
        request_id="leg1",
        status="sent",
        sent_at=T0 + timedelta(minutes=1),
    )
    uow.add(p_leg)
    await uow.flush()
    await uow.staff_ledger.append(
        LedgerSpec(
            staff_id=staff.id,
            link_id=sale2.link_id,
            buyer_id=9202,
            event_type="payout_deduct",
            idempotency_key="legacy:p:leg1",
            payout_id=p_leg.id,
            goods_kind="game_payout",
            method="payout",
            stars_rate_micros=15_000,
            net_usd_micros=-7_500_000,
            commission_usd_micros=-3_750_000,
            created_at=T0 + timedelta(minutes=1),
        )
    )
    await record_invoice_refund(uow, inv2.id, now=T0 + timedelta(minutes=5))
    bal2 = await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=2))
    assert bal2.available_micros == 4_850_000


async def test_per_link_payout_deduction_and_link_cohort_conversion(uow: Uow) -> None:
    """P2.3: Payout deduct attaches to deposit's link_id; link cohort counts that link's sales."""
    staff = await uow.staff.create("LinksS", rate_games_bps=5000)
    staff.crypto_hold_hours = 0
    link_a = await uow.staff.create_link(staff.id, "ch_a", "Channel A")
    link_b = await uow.staff.create_link(staff.id, "ch_b", "Channel B")
    uow.add(User(id=9301, first_name="TwoLinkBuyer"))
    await uow.flush()
    await attribute_entry(uow, 9301, "ch_a", is_new_user=True, channel="bot", now=T0)
    guest_b = await web_guests.new_guest(uow, ref_code="ch_b")
    inv_b = _inv(guest_b, cents=1000, at=T0 + timedelta(minutes=1))
    uow.add(inv_b)
    await uow.flush()
    sale_b = await record_sale(uow, inv_b, now=T0 + timedelta(minutes=1))
    assert sale_b is not None
    assert await web_guests.merge(uow, guest_b, 9301, user_is_new=False) is web_guests.Merged.MOVED
    assert await resolve_review(uow, sale_b.id, approve=True, now=T0 + timedelta(minutes=2))
    p1 = Payout(
        user_id=9301,
        amount=500,
        request_id="lnk1",
        status="sent",
        sent_at=T0 + timedelta(minutes=3),
    )
    uow.add(p1)
    await uow.flush()
    await record_game_payout(uow, p1, now=T0 + timedelta(minutes=3))
    rep_a = await build_report(uow, staff, "all", T0 + timedelta(days=2), TZ, link_id=link_a.id)
    rep_b = await build_report(uow, staff, "all", T0 + timedelta(days=2), TZ, link_id=link_b.id)
    rep_all = await build_report(uow, staff, "all", T0 + timedelta(days=2), TZ)
    assert rep_a.money.sales_count == 0 and rep_a.money.payout_deduct_micros == 0
    assert rep_a.money.commission_micros == 0
    assert rep_a.traffic.attributed == 1 and rep_a.traffic.cohort_buyers == 0
    assert rep_b.money.sales_count == 1 and rep_b.money.commission_micros == 1_100_000
    assert rep_all.traffic.attributed == 1 and rep_all.traffic.cohort_buyers == 1
    assert rep_all.money.commission_micros == 1_100_000


def test_zz3staffpolicies_migration_and_immutability_triggers(tmp_path: Path) -> None:
    """Migration zz2staffaudit3 -> head creates immutable staff_payout_policies table."""
    db_file = tmp_path / "policies.db"
    cfg = Config("alembic.ini")
    cfg.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db_file.as_posix()}")
    command.upgrade(cfg, "zz2staffaudit3")
    command.upgrade(cfg, "head")
    with closing(sqlite3.connect(db_file)) as conn:
        conn.execute("INSERT INTO staff_members (id, name) VALUES (1, 'P')")
        conn.execute(
            "INSERT INTO staff_payout_policies (payout_id, staff_id, deduct, stars_rate_micros)"
            " VALUES (10, 1, 0, 15000)"
        )
        with pytest.raises(sqlite3.IntegrityError, match="immutable"):
            conn.execute("UPDATE staff_payout_policies SET deduct = 1 WHERE payout_id = 10")
        with pytest.raises(sqlite3.IntegrityError, match="never deleted"):
            conn.execute("DELETE FROM staff_payout_policies WHERE payout_id = 10")

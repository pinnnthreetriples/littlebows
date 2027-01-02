"""Unit regression tests covering P1/P2 financial & guest-merge findings from PR #702 audit."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from pydantic import SecretStr

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import User
from shop_bot.repos.linked import DIFFERENT
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests
from shop_bot.services.fulfil import mark_paid
from shop_bot.services.staff.accounting import (
    USD_MICROS,
    record_game_payout,
    record_invoice_refund,
    record_sale,
)
from shop_bot.services.staff.attribution import attribute_entry
from shop_bot.services.staff.payouts import manual_adjust, resolve_review
from shop_bot.services.staff.reports import build_csv, build_report
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN

T0 = datetime(2026, 12, 1, 12, 0, 0)
TZ = ZoneInfo("Europe/Moscow")


def _inv(
    uid: int,
    *,
    kind: str = "game_tries",
    method: str = "stars",
    stars: int = 1000,
    cents: int = 0,
    at: datetime = T0,
) -> Invoice:
    return Invoice(
        user_id=uid,
        kind=kind,
        item=1,
        method=method,
        status="paid",
        stars=stars,
        cents=cents,
        paid_at=at,
    )


async def test_p1_1_refund_after_approval_zeros_available_and_flagged(uow: Uow) -> None:
    staff = await uow.staff.create("S1", rate_shop_bps=5000, telegram_id=1100)
    staff.stars_hold_days = 0
    await uow.staff.create_link(staff.id, "s1_link")
    uow.add(User(id=1100, first_name="Self"))
    await uow.flush()
    await attribute_entry(uow, 1100, "s1_link", is_new_user=True, channel="bot", now=T0)
    inv = _inv(1100, kind="video", stars=100, at=T0)
    uow.add(inv)
    await uow.flush()
    sale = await record_sale(uow, inv, now=T0)
    assert sale is not None and sale.review_flag == "self_ref"
    assert await resolve_review(uow, sale.id, approve=True, now=T0)
    assert (await uow.staff_ledger.balances(staff.id, T0)).available_micros == 650_000
    await record_invoice_refund(uow, inv.id, now=T0 + timedelta(hours=1), note="stars ref")
    bal = await uow.staff_ledger.balances(staff.id, T0 + timedelta(hours=2))
    assert (bal.available_micros, bal.pending_micros, bal.flagged_micros) == (0, 0, 0)


async def test_p1_2_payout_order_independence_held_and_free_wins(uow: Uow) -> None:
    staff = await uow.staff.create("S2", rate_games_bps=5000)
    staff.stars_hold_days = 0
    await uow.staff.create_link(staff.id, "s2_link")
    for uid in (2101, 2102, 2103, 2104):
        uow.add(User(id=uid, first_name=f"U{uid}", banned=(uid == 2102)))
    await uow.flush()
    for uid in (2101, 2102, 2103, 2104):
        await attribute_entry(uow, uid, "s2_link", is_new_user=True, channel="bot", now=T0)
    # A) Deposit -> Payout -> Full refund => $0.00 (no lingering -$3.75).
    inv_a = _inv(2101, stars=1000, at=T0)
    uow.add(inv_a)
    await uow.flush()
    await record_sale(uow, inv_a, now=T0)
    p_a = Payout(
        user_id=2101, amount=500, request_id="pa", status="sent", sent_at=T0 + timedelta(minutes=5)
    )
    uow.add(p_a)
    await uow.flush()
    await record_game_payout(uow, p_a, now=T0 + timedelta(minutes=5))
    assert (
        await uow.staff_ledger.balances(staff.id, T0 + timedelta(minutes=6))
    ).available_micros == 2_750_000
    await record_invoice_refund(uow, inv_a.id, now=T0 + timedelta(minutes=10))
    assert (
        await uow.staff_ledger.balances(staff.id, T0 + timedelta(minutes=11))
    ).available_micros == 0
    # B) Flagged deposit -> Payout -> Approve => $2.75.
    inv_b = _inv(2102, stars=1000, at=T0)
    uow.add(inv_b)
    await uow.flush()
    sale_b = await record_sale(uow, inv_b, now=T0)
    assert sale_b is not None and sale_b.review_flag == "banned"
    p_b = Payout(
        user_id=2102, amount=500, request_id="pb", status="sent", sent_at=T0 + timedelta(minutes=5)
    )
    uow.add(p_b)
    await uow.flush()
    await record_game_payout(uow, p_b, now=T0 + timedelta(minutes=5))
    assert await resolve_review(uow, sale_b.id, approve=True, now=T0 + timedelta(minutes=10))
    assert (
        await uow.staff_ledger.balances(staff.id, T0 + timedelta(minutes=11))
    ).available_micros == 2_750_000
    # C) «Уже отправил» (held_at != None) with surviving deposit => +$2.75 (total $5.50).
    inv_c = _inv(2103, stars=1000, at=T0)
    uow.add(inv_c)
    await uow.flush()
    await record_sale(uow, inv_c, now=T0)
    p_c = Payout(
        user_id=2103,
        amount=500,
        request_id="pc",
        status="sent",
        held_at=T0,
        sent_at=T0 + timedelta(minutes=5),
    )
    uow.add(p_c)
    await uow.flush()
    await record_game_payout(uow, p_c, now=T0 + timedelta(minutes=5))
    assert (
        await uow.staff_ledger.balances(staff.id, T0 + timedelta(minutes=11))
    ).available_micros == 5_500_000
    # D) Old free-spin payout on Day 1 never eats Day 5 deposit (+$6.50 -> total $12.00).
    p_old = Payout(user_id=2104, amount=500, request_id="pd", status="sent", sent_at=T0)
    uow.add(p_old)
    await uow.flush()
    await record_game_payout(uow, p_old, now=T0)
    inv_d = _inv(2104, stars=1000, at=T0 + timedelta(days=5))
    uow.add(inv_d)
    await uow.flush()
    await record_sale(uow, inv_d, now=T0 + timedelta(days=5))
    assert (
        await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=6))
    ).available_micros == 12_000_000


async def test_p1_3_guest_merge_canonical_headroom_refund_and_self_ref(uow: Uow) -> None:
    staff = await uow.staff.create("S3", rate_shop_bps=5000, rate_games_bps=5000, telegram_id=3199)
    staff.stars_hold_days = 0
    staff.crypto_hold_hours = 0
    await uow.staff.create_link(staff.id, "s3_web")
    g1 = await web_guests.new_guest(uow, ref_code="s3_web")
    uow.add(User(id=3101, first_name="Fresh1"))
    inv1 = _inv(g1, kind="game_tries", method="cryptobot", stars=0, cents=1000, at=T0)
    uow.add(inv1)
    await uow.flush()
    await record_sale(uow, inv1, now=T0)
    assert await web_guests.merge(uow, g1, 3101, user_is_new=True) is web_guests.Merged.MOVED
    p1 = Payout(
        user_id=3101, amount=500, request_id="pg1", status="sent", sent_at=T0 + timedelta(minutes=5)
    )
    uow.add(p1)
    await uow.flush()
    await record_game_payout(uow, p1, now=T0 + timedelta(minutes=5))
    inv2 = _inv(3101, kind="video", method="stars", stars=100, at=T0 + timedelta(minutes=6))
    uow.add(inv2)
    await uow.flush()
    await record_sale(uow, inv2, now=T0 + timedelta(minutes=6))
    mon = await uow.staff_reports.period_money(staff_id=staff.id)
    assert mon.buyers_count == 1
    assert (
        await uow.staff_ledger.balances(staff.id, T0 + timedelta(hours=1))
    ).available_micros == 1_750_000
    g2 = await web_guests.new_guest(uow, ref_code="s3_web")
    uow.add(User(id=3102, first_name="OldOrg"))
    inv3 = _inv(g2, kind="premium", method="cryptobot", stars=0, cents=1000, at=T0)
    uow.add(inv3)
    await uow.flush()
    await record_sale(uow, inv3, now=T0)
    await record_invoice_refund(uow, inv3.id, now=T0 + timedelta(minutes=1))
    assert await web_guests.merge(uow, g2, 3102, user_is_new=False) is web_guests.Merged.MOVED
    bal2 = await uow.staff_ledger.balances(staff.id, T0 + timedelta(hours=1))
    assert (bal2.available_micros, bal2.flagged_micros) == (1_750_000, 0)
    g3 = await web_guests.new_guest(uow, ref_code="s3_web")
    uow.add(User(id=3199, first_name="StaffOwn"))
    inv4 = _inv(g3, kind="video", method="cryptobot", stars=0, cents=1000, at=T0)
    uow.add(inv4)
    await uow.flush()
    sale4 = await record_sale(uow, inv4, now=T0)
    assert await web_guests.merge(uow, g3, 3199, user_is_new=True) is web_guests.Merged.MOVED
    assert sale4 is not None
    await uow.refresh(sale4)
    assert sale4.review_flag == "self_ref"


async def test_p1_5_admin_excluded_without_posthog_and_p2_checks(uow: Uow) -> None:
    cfg = Settings(bot_token=SecretStr(TEST_TOKEN), admin_ids=(ADMIN_ID,))
    staff = await uow.staff.create("S4", rate_shop_bps=0, rate_games_bps=5000)
    staff.stars_hold_days = 0
    link = await uow.staff.create_link(staff.id, "s4_go")
    uow.add(User(id=ADMIN_ID, first_name="EnvAdmin"))
    uow.add(User(id=4101, first_name="ZeroBuyer"))
    uow.add(User(id=4102, first_name="ClearedLinked"))
    await uow.flush()
    await attribute_entry(uow, ADMIN_ID, "s4_go", is_new_user=True, channel="bot", now=T0)
    await attribute_entry(uow, 4101, "s4_go", is_new_user=True, channel="bot", now=T0)
    await attribute_entry(uow, 4102, "s4_go", is_new_user=True, channel="bot", now=T0)
    inv_adm = Invoice(
        user_id=ADMIN_ID,
        kind="game_tries",
        item=1,
        method="stars",
        status="pending",
        stars=100,
        cents=0,
    )
    uow.add(inv_adm)
    await uow.flush()
    assert await mark_paid(uow, inv_adm.id, "ch_adm", config=cfg)
    assert await uow.staff_ledger.sale_for_invoice(inv_adm.id) is None
    inv_zero = _inv(4101, kind="video", stars=100, at=T0)
    uow.add(inv_zero)
    await uow.flush()
    sale_z = await record_sale(uow, inv_zero, config=cfg, now=T0)
    assert sale_z is not None and sale_z.commission_usd_micros == 0
    assert sale_z.net_usd_micros == 1_300_000
    gid = await uow.linked.add_group(("ipx", "uax"), [4102])
    assert await uow.linked.decide(gid, DIFFERENT)
    inv_lnk = _inv(4102, kind="game_tries", stars=100, at=T0)
    uow.add(inv_lnk)
    await uow.flush()
    sale_l = await record_sale(uow, inv_lnk, config=cfg, now=T0)
    assert sale_l is not None and sale_l.review_flag == ""
    rep = await build_report(uow, staff, "all", T0, TZ)
    assert rep.traffic.linked == 0 and rep.money.sales_count == 2
    await manual_adjust(uow, staff.id, USD_MICROS, "Возврат @buyer 555000333", now=T0)
    rows, truncated = await uow.staff_reports.entries_for_csv(staff.id)
    assert not truncated
    staff_csv = build_csv(
        rows, {link.id: link.code}, T0, TZ, reveal_buyers=False, secret=TEST_TOKEN
    ).decode("utf-8-sig")
    owner_csv = build_csv(
        rows, {link.id: link.code}, T0, TZ, reveal_buyers=True, secret=TEST_TOKEN
    ).decode("utf-8-sig")
    assert "@buyer" in owner_csv and "555000333" in owner_csv
    assert "@buyer" not in staff_csv and "555000333" not in staff_csv

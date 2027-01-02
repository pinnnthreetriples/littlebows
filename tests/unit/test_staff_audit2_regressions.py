"""Regression tests for PR #702 audit #2: holds, frozen rates, CSV, Mini App retry, scaling, DB."""

import sqlite3
from contextlib import closing
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import event
from sqlalchemy.exc import OperationalError

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.staff.accounting import (
    record_game_payout,
    record_invoice_refund,
    record_sale,
)
from shop_bot.services.staff.attribution import attribute_entry
from shop_bot.services.staff.payouts import pay_salary, resolve_review
from shop_bot.services.staff.reports import build_csv, fmt_cents, fmt_usd_precise
from shop_bot.webapp import middleware
from shop_bot.webapp.auth import WebUser
from tests.handlers.harness import TEST_TOKEN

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


async def test_refund_during_hold_leaves_zero_available_and_refuses_payout(uow: Uow) -> None:
    """Critical #2: Deposit (22d hold) -> Payout -> Full refund during hold => $0 avail, $0 pend."""
    staff = await uow.staff.create("HoldStaff", rate_games_bps=5000)
    assert staff.stars_hold_days == 22
    await uow.staff.create_link(staff.id, "hold_link")
    uow.add(User(id=6101, first_name="Player"))
    await uow.flush()
    await attribute_entry(uow, 6101, "hold_link", is_new_user=True, channel="bot", now=T0)
    inv = _inv(6101, stars=1000, at=T0)
    uow.add(inv)
    await uow.flush()
    await record_sale(uow, inv, now=T0)
    p1 = Payout(
        user_id=6101, amount=500, request_id="h1", status="sent", sent_at=T0 + timedelta(days=1)
    )
    uow.add(p1)
    await uow.flush()
    await record_game_payout(uow, p1, now=T0 + timedelta(days=1))
    b_mid = await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=1))
    assert (b_mid.available_micros, b_mid.pending_micros) == (0, 2_750_000)
    await record_invoice_refund(uow, inv.id, now=T0 + timedelta(days=2))
    b_during = await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=2))
    assert (b_during.available_micros, b_during.pending_micros) == (0, 0)
    with pytest.raises(Notice):
        await pay_salary(uow, staff.id, 100_000, "try", now=T0 + timedelta(days=2))
    b_after = await uow.staff_ledger.balances(staff.id, T0 + timedelta(days=30))
    assert (b_after.available_micros, b_after.pending_micros) == (0, 0)


async def test_rate_change_never_recalculates_previous_payouts(uow: Uow) -> None:
    """Critical #3: Payout 1 at 15k (-$0.75), rate -> 20k, Payout 2 (-$1.00) => $4.75, not $4.50."""
    staff = await uow.staff.create("FxStaff", rate_games_bps=5000)
    staff.stars_hold_days = 0
    await uow.staff.create_link(staff.id, "fx_link")
    uow.add(User(id=6201, first_name="P1"))
    uow.add(User(id=6202, first_name="P2", banned=True))
    await uow.flush()
    await attribute_entry(uow, 6201, "fx_link", is_new_user=True, channel="bot", now=T0)
    await attribute_entry(uow, 6202, "fx_link", is_new_user=True, channel="bot", now=T0)
    inv1 = _inv(6201, stars=1000, at=T0)
    inv2 = _inv(6202, stars=1000, at=T0)
    uow.add(inv1)
    uow.add(inv2)
    await uow.flush()
    await record_sale(uow, inv1, now=T0)
    sale2 = await record_sale(uow, inv2, now=T0)
    assert sale2 is not None and sale2.review_flag == "banned"
    p1 = Payout(
        user_id=6201, amount=100, request_id="fx1", status="sent", sent_at=T0 + timedelta(minutes=1)
    )
    p2_flagged = Payout(
        user_id=6202,
        amount=100,
        request_id="fx2f",
        status="sent",
        sent_at=T0 + timedelta(minutes=1),
    )
    uow.add(p1)
    uow.add(p2_flagged)
    await uow.flush()
    await record_game_payout(uow, p1, now=T0 + timedelta(minutes=1))
    await record_game_payout(uow, p2_flagged, now=T0 + timedelta(minutes=1))
    assert (
        await uow.staff_ledger.balances(staff.id, T0 + timedelta(minutes=2))
    ).available_micros == 5_750_000
    await uow.settings.set("staff_stars_out_micros", "20000")
    p2 = Payout(
        user_id=6201, amount=100, request_id="fx2", status="sent", sent_at=T0 + timedelta(minutes=5)
    )
    uow.add(p2)
    await uow.flush()
    await record_game_payout(uow, p2, now=T0 + timedelta(minutes=5))
    assert (
        await uow.staff_ledger.balances(staff.id, T0 + timedelta(minutes=6))
    ).available_micros == 4_750_000
    # Approving flagged deposit uses p2_flagged's frozen rate (15k -> -$0.75, not 20k -> -$1.00):
    assert await resolve_review(uow, sale2.id, approve=True, now=T0 + timedelta(minutes=10))
    assert (
        await uow.staff_ledger.balances(staff.id, T0 + timedelta(minutes=11))
    ).available_micros == 4_750_000 + 5_750_000


async def test_csv_negative_cents_precision_and_truncation_flag(uow: Uow) -> None:
    """Negative CryptoBot refund shows -1.23 (not -2.77), and limit signals truncation."""
    assert fmt_cents(-123) == "-1.23" and fmt_cents(123) == "1.23"
    assert fmt_usd_precise(10_006_500) == "$10.006500" and fmt_usd_precise(10_000_000) == "$10.00"
    staff = await uow.staff.create("CsvStaff", rate_shop_bps=5000)
    staff.crypto_hold_hours = 0
    link = await uow.staff.create_link(staff.id, "csv_neg")
    uow.add(User(id=6301, first_name="Crypto"))
    await uow.flush()
    await attribute_entry(uow, 6301, "csv_neg", is_new_user=True, channel="bot", now=T0)
    inv = _inv(6301, kind="video", method="cryptobot", stars=0, cents=123, at=T0)
    uow.add(inv)
    await uow.flush()
    await record_sale(uow, inv, now=T0)
    await record_invoice_refund(uow, inv.id, now=T0 + timedelta(minutes=1))
    rows, truncated = await uow.staff_reports.entries_for_csv(staff.id)
    assert len(rows) == 2 and not truncated
    text_csv = build_csv(
        rows, {link.id: link.code}, T0, TZ, reveal_buyers=True, secret=TEST_TOKEN
    ).decode("utf-8-sig")
    assert ";-1.23;" in text_csv and ";-2.77;" not in text_csv
    page, was_cut = await uow.staff_reports.entries_for_csv(staff.id, limit=1)
    assert len(page) == 1 and was_cut is True


async def test_miniapp_commit_failure_does_not_lose_attribution(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    """If Mini App newcomer commit fails, retry with same initData still attributes the buyer."""
    middleware._LAUNCH_SEEN.clear()
    staff = await uow.staff.create("AppStaff", rate_games_bps=5000)
    await uow.staff.create_link(staff.id, "app_retry")
    await uow.commit()
    who = WebUser(
        id=6401,
        first_name="Retry",
        username="retryu",
        language_code="ru",
        start_param="app_retry",
        auth_date=1700000000,
    )
    real_commit = uow.commit
    calls = 0

    async def flaky_commit() -> None:
        nonlocal calls
        calls += 1
        if calls == 1:
            await uow.rollback()
            raise OperationalError("COMMIT", {}, Exception("busy"))
        await real_commit()

    monkeypatch.setattr(uow, "commit", flaky_commit)
    with pytest.raises(OperationalError):
        await middleware._newcomer(uow, who)
    assert await uow.staff.attribution(6401) is None
    await middleware._newcomer(uow, who)
    attr = await uow.staff.attribution(6401)
    assert attr is not None and attr.staff_id == staff.id
    # Subsequent call with same auth_date does not double-count returning clicks:
    await middleware._returning_launch(uow, who)
    counts = await uow.staff.traffic_counts(staff_id=staff.id)
    assert counts.clicks_new == 1 and counts.clicks_returning == 0


async def test_traffic_counts_avoids_quadratic_correlated_scan(uow: Uow) -> None:
    """4x more buyers scales SQLite work linearly, not 16x (no correlated coalesce scan)."""
    staff = await uow.staff.create("PerfStaff", rate_shop_bps=5000)
    staff.stars_hold_days = 0
    link = await uow.staff.create_link(staff.id, "perf_link")

    async def add_buyers(start_id: int, count: int) -> None:
        for i in range(start_id, start_id + count):
            uow.add(User(id=i, first_name=f"B{i}"))
        await uow.flush()
        for i in range(start_id, start_id + count):
            await attribute_entry(uow, i, "perf_link", is_new_user=True, channel="bot", now=T0)
            inv = _inv(i, kind="video", stars=100, at=T0)
            uow.add(inv)
            await uow.flush()
            await record_sale(uow, inv, now=T0)
        await uow.flush()

    await add_buyers(70_000, 60)
    conn = await uow.session.connection()
    captured: list[tuple[str, object]] = []

    def _capture(_c, _cur, stmt, params, _ctx, _many) -> None:
        if "user_attributions" in stmt:
            captured.append((stmt, params))

    event.listen(conn.sync_connection.engine, "before_cursor_execute", _capture)
    try:
        c1 = await uow.staff.traffic_counts(staff_id=staff.id)
    finally:
        event.remove(conn.sync_connection.engine, "before_cursor_execute", _capture)
    assert c1.attributed == 60 and c1.cohort_buyers == 60 and captured
    stmt, params = captured[0]
    plan = (await conn.exec_driver_sql(f"EXPLAIN QUERY PLAN {stmt}", params)).all()
    plan_text = "\n".join(str(r) for r in plan)
    assert "MATERIALIZE" in plan_text or "AUTOMATIC COVERING INDEX" in plan_text
    assert "CORRELATED" not in plan_text or "staff_ledger" not in plan_text.split("CORRELATED")[1]
    assert link.id > 0


def test_upgrade_from_zy1stafflinks_installs_immutable_trigger(tmp_path: Path) -> None:
    """DB already migrated to zy1stafflinks gets staff_ledger_immutable on upgrade to head."""
    db_file = tmp_path / "old_staff.db"
    cfg = Config("alembic.ini")
    cfg.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db_file.as_posix()}")
    command.upgrade(cfg, "zy1stafflinks")
    with closing(sqlite3.connect(db_file)) as conn:
        names = {
            r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'trigger'")
        }
        assert "staff_ledger_never_deleted" in names
        assert "staff_ledger_immutable" not in names
    command.upgrade(cfg, "head")
    with closing(sqlite3.connect(db_file)) as conn:
        names = {
            r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'trigger'")
        }
        assert "staff_ledger_immutable" in names
        conn.execute("INSERT INTO staff_members (id, name) VALUES (1, 'A')")
        conn.execute(
            "INSERT INTO staff_ledger (staff_id, event_type, idempotency_key, commission_usd_micros)"
            " VALUES (1, 'adjust', 'k1', 1000000)"
        )
        with pytest.raises(sqlite3.IntegrityError, match="immutable"):
            conn.execute("UPDATE staff_ledger SET commission_usd_micros = 9999999")

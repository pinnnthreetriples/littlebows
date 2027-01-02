"""Regression tests for PR #702 audit #3: parallel Mini App dedup and DB trigger guards."""

import asyncio
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests
from shop_bot.services.fulfil import check_crypto, mark_paid
from shop_bot.webapp import middleware
from shop_bot.webapp.auth import WebUser
from tests.handlers.harness import TEST_TOKEN

T0 = datetime(2026, 12, 1, 12, 0, 0)


async def test_returning_parallel_miniapp_calls_count_once(
    sessionmaker: async_sessionmaker,
) -> None:
    """P2: Three parallel returning Mini App requests for one auth_date count as exactly 1 click."""
    middleware._LAUNCH_SEEN.clear()
    async with sessionmaker() as s0:
        u0 = Uow(s0)
        staff = await u0.staff.create("ParStaff", rate_games_bps=5000)
        await u0.staff.create_link(staff.id, "par_code")
        u0.add(User(id=8601, first_name="RetUser"))
        await u0.commit()
        staff_id = staff.id

    who = WebUser(8601, "RetUser", "retu", "ru", "par_code", 1700000500)

    async def hit() -> None:
        async with sessionmaker() as s:
            await middleware._returning_launch(Uow(s), who)

    await asyncio.gather(hit(), hit(), hit())
    # Next distinct launch (different auth_date) counts as a 2nd returning click.
    who2 = WebUser(8601, "RetUser", "retu", "ru", "par_code", 1700000900)
    async with sessionmaker() as s2:
        await middleware._returning_launch(Uow(s2), who2)
    async with sessionmaker() as s_chk:
        counts = await Uow(s_chk).staff.traffic_counts(staff_id=staff_id)
        assert counts.clicks_returning == 2


def test_hold_created_at_and_review_triggers_on_upgraded_db(tmp_path: Path) -> None:
    """P2: Upgrade from zz1staffguard blocks mutating hold_until, created_at, and review abuse."""
    db_file = tmp_path / "guard3.db"
    cfg = Config("alembic.ini")
    cfg.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db_file.as_posix()}")
    command.upgrade(cfg, "zz1staffguard")
    command.upgrade(cfg, "head")
    with closing(sqlite3.connect(db_file)) as conn:
        conn.execute("INSERT INTO staff_members (id, name) VALUES (1, 'G')")
        conn.execute(
            "INSERT INTO staff_ledger (staff_id, event_type, idempotency_key, commission_usd_micros,"
            " hold_until, review_flag, review_state) VALUES (1, 'sale', 'g1', 6500000,"
            " '2026-12-23 12:00:00', 'banned', '')"
        )
        with pytest.raises(sqlite3.IntegrityError, match="immutable"):
            conn.execute("UPDATE staff_ledger SET hold_until = NULL")
        with pytest.raises(sqlite3.IntegrityError, match="immutable"):
            conn.execute("UPDATE staff_ledger SET created_at = '2020-01-01 00:00:00'")
        with pytest.raises(sqlite3.IntegrityError, match="invalid staff_ledger review transition"):
            conn.execute("UPDATE staff_ledger SET review_flag = ''")
        conn.execute("UPDATE staff_ledger SET review_state = 'rejected'")
        with pytest.raises(sqlite3.IntegrityError, match="invalid staff_ledger review transition"):
            conn.execute("UPDATE staff_ledger SET review_state = 'approved'")
        cols = {r[1] for r in conn.execute("PRAGMA table_info(link_clicks)")}
        assert "dedup_key" in cols


async def test_crypto_paid_during_guest_merge_and_control(
    sessionmaker: async_sessionmaker,
) -> None:
    """P1.2: Guest merge while CryptoBot HTTP poll is in flight still records the $4.85 sale."""
    cfg = Settings(bot_token=SecretStr(TEST_TOKEN))
    async with sessionmaker() as s0:
        uow0 = Uow(s0)
        staff = await uow0.staff.create("S2", rate_games_bps=5000)
        staff.crypto_hold_hours = 0
        await uow0.staff.create_link(staff.id, "s2_merge")
        g1 = await web_guests.new_guest(uow0, ref_code="s2_merge")
        g2 = await web_guests.new_guest(uow0, ref_code="s2_merge")
        uow0.add(User(id=8201, first_name="RaceTG"))
        uow0.add(User(id=8202, first_name="CtrlTG"))
        inv1 = Invoice(
            user_id=g1,
            kind="game_tries",
            item=1,
            method="cryptobot",
            status="pending",
            stars=0,
            cents=1000,
            external_id="e1",
        )
        inv2 = Invoice(
            user_id=g2,
            kind="game_tries",
            item=1,
            method="cryptobot",
            status="pending",
            stars=0,
            cents=1000,
            external_id="e2",
        )
        uow0.add(inv1)
        uow0.add(inv2)
        await uow0.commit()
        staff_id, inv1_id, inv2_id = staff.id, inv1.id, inv2.id

    class _RaceProvider:
        can_cancel = False

        async def get_status(self, _ext_id: str) -> str:
            async with sessionmaker() as s_merge:
                u_m = Uow(s_merge)
                assert (
                    await web_guests.merge(u_m, g1, 8201, user_is_new=True)
                    is web_guests.Merged.MOVED
                )
                await u_m.commit()
            return "paid"

    async with sessionmaker() as s1:
        u1 = Uow(s1)
        loaded = await u1.invoices.get(inv1_id)
        assert loaded is not None and loaded.user_id == g1
        assert await check_crypto(u1, _RaceProvider(), loaded, config=cfg) == "paid"  # type: ignore[arg-type]
        assert loaded.user_id == 8201
        assert not await mark_paid(u1, inv1_id, config=cfg)
        sale1 = await u1.staff_ledger.sale_for_invoice(inv1_id)
        assert (
            sale1 is not None
            and sale1.buyer_id == 8201
            and sale1.commission_usd_micros == 4_850_000
        )
    async with sessionmaker() as s2:
        u2 = Uow(s2)
        assert await web_guests.merge(u2, g2, 8202, user_is_new=True) is web_guests.Merged.MOVED
        await u2.commit()
        assert await mark_paid(u2, inv2_id, config=cfg)
        await u2.commit()
        bal = await u2.staff_ledger.balances(staff_id, T0 + timedelta(days=2))
        assert bal.available_micros == 9_700_000

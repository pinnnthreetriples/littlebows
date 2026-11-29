"""One identity for both messengers: ids, the `users` row of a Discord user, the migration, and
every Telegram job leaving Discord users alone."""

import asyncio
import sqlite3
from contextlib import closing
from datetime import timedelta
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import OWNER_DISCORD_ID, Settings
from shop_bot.db.migrate import ALEMBIC_INI, upgrade
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.notices import AutoNotice
from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.identity import DISCORD_MIN, is_discord, platform_of
from shop_bot.services.lifetime import utc_now
from tests.unit.test_migrations import _migrate

DC = 1076926540429926470
TG = 5


def _config(**kwargs: object) -> Settings:
    return Settings(bot_token="1:test", **kwargs)  # type: ignore[call-arg]  # noqa: S106


def test_platform_bounds() -> None:
    assert platform_of(1) == "tg"
    assert platform_of(2**52) == "tg"
    assert platform_of(DISCORD_MIN - 1) == "tg"
    assert platform_of(DISCORD_MIN) == "dc"
    assert platform_of(DC) == "dc"
    assert is_discord(DC) and not is_discord(TG)


async def test_touch_creates_the_users_row_once(uow: Uow) -> None:
    await uow.discord_users.touch(DC, "ann", "Ann", "en-US")
    await uow.discord_users.touch(DC, "ann2", "Anna", "ru")
    await uow.commit()
    row = await uow.users.get(DC)
    assert row is not None
    assert (row.platform, row.username, row.first_name, row.banned) == ("dc", "ann2", "Anna", False)
    profile = await uow.discord_users.get(DC)
    assert profile is not None and profile.username == "ann2"


async def test_lang_and_ban_live_in_users(uow: Uow) -> None:
    await uow.discord_users.touch(DC, None, "Ann", None)
    await uow.discord_users.set_lang(DC, "de")
    await uow.users.set_banned(DC, True)
    await uow.commit()
    row = await uow.users.get(DC)
    assert row is not None and row.lang == "de"
    profile, _ = await uow.discord_users.touch(DC, None, "Ann", None)
    assert (profile.lang, profile.banned) == ("de", True)


async def test_dm_channel_is_remembered(uow: Uow) -> None:
    await uow.discord_users.touch(DC, None, "Ann", None)
    await uow.discord_users.set_dm_channel(DC, 777)
    await uow.commit()
    profile = await uow.discord_users.get(DC)
    assert profile is not None and profile.dm_channel_id == 777


async def test_a_discord_user_can_own_orders_and_invoices(uow: Uow) -> None:
    await uow.discord_users.touch(DC, None, "Ann", None)
    uow.session.add(Order(user_id=DC, product_name="v", price_cents=100, total_cents=100))
    uow.session.add(
        Invoice(user_id=DC, kind="video", item=1, method="cryptobot", cents=100, stars=0)
    )
    await uow.commit()
    row = await uow.users.get(DC)
    assert row is not None and row.id == DC


async def test_broadcast_audiences_include_discord_users(uow: Uow) -> None:
    await uow.users.touch(TG, None, "Tg", None)
    await uow.discord_users.touch(DC, None, "Dc", None)
    await uow.users.add_tries(DC, 0, bonus=True)
    await uow.commit()
    assert await uow.users.audience() == [TG, DC]
    assert [uid for uid, _ in await uow.users.audience_langs()] == [TG, DC]

    notice = AutoNotice(delay_minutes=0, audience="all", stop_on=[])
    now = utc_now() + timedelta(minutes=1)
    assert await uow.notices.due_users(notice, now, [], 10) == [TG, DC]


async def test_luck_reminder_reaches_discord_users(sessionmaker: async_sessionmaker) -> None:
    from shop_bot.db.models.games import GamePlay

    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(TG, None, "Tg", None)
        await uow.discord_users.touch(DC, None, "Dc", None)
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        for uid in (TG, DC):
            session.add(
                GamePlay(
                    user_id=uid, game_id=game.id, free=True, day="2026-11-01", request_id=f"r{uid}"
                )
            )
        await uow.commit()
        assert [u for u, _ in await uow.users.luck_reminder_due("2026-11-06", 10)] == [TG, DC]


async def test_admins(sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch) -> None:
    config = _config(admin_ids=(TG,), discord_admin_ids=(DC,))
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await admins.is_admin(uow, config, DC)
        assert await admins.is_admin(uow, config, TG)
        assert not await admins.is_admin(uow, config, DC + 1)
        assert await admins.all_ids(uow, config) == [TG]


def test_discord_admin_ids_parse(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("BOT_TOKEN", "1:test")
    monkeypatch.setenv("DISCORD_ADMIN_IDS", f"[{DC}, {DC + 1}]")
    assert Settings().discord_admin_ids == (DC, DC + 1)  # type: ignore[call-arg]
    monkeypatch.setenv("DISCORD_ADMIN_IDS", f"{DC}, {DC + 1}")
    assert Settings().discord_admin_ids == (DC, DC + 1)  # type: ignore[call-arg]
    monkeypatch.delenv("DISCORD_ADMIN_IDS")
    assert Settings().discord_admin_ids == (OWNER_DISCORD_ID,)  # type: ignore[call-arg]


BEFORE = "t5discordusers"


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


async def test_migration_backfills_discord_users_and_goes_back(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (5, 'tg', 0)")
        conn.execute(
            "INSERT INTO discord_users (id, username, display_name, lang, banned)"
            " VALUES (?, 'ann', 'Ann', 'ru', 1)",
            (DC,),
        )
    await upgrade(url)
    await upgrade(url)
    assert _rows(db, "SELECT id, platform FROM users ORDER BY id") == [(5, "tg"), (DC, "dc")]
    assert _rows(
        db,
        "SELECT username, first_name, lang, banned, blocked FROM users WHERE id=1076926540429926470",
    ) == [("ann", "Ann", "ru", 1, 0)]
    assert _rows(db, "SELECT dm_channel_id FROM discord_users") == [(None,)]

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    columns = {r[1] for r in _rows(db, "PRAGMA table_info('users')")}
    assert "platform" not in columns
    assert "dm_channel_id" not in {r[1] for r in _rows(db, "PRAGMA table_info('discord_users')")}
    assert _rows(db, "SELECT id FROM users ORDER BY id") == [(5,), (DC,)]
    await upgrade(url)

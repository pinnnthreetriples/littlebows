"""Merging a web guest preserves game wallet, keys and withdrawal window; guests get no scenario."""

import asyncio
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests
from shop_bot.services.games.play import play
from shop_bot.services.games.scenarios import set_enabled
from shop_bot.services.seed import seed
from shop_bot.services.web_guests import Merged

TG = 888
NOW = datetime(2026, 12, 20, 12, 0)


@pytest.fixture
async def migrated(tmp_path: Path) -> AsyncIterator[async_sessionmaker]:
    url = f"sqlite+aiosqlite:///{(tmp_path / 'bot.db').as_posix()}"
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.upgrade, config, "head")
    engine = make_engine(url)
    maker = make_sessionmaker(engine)
    async with maker() as session:
        await seed(session)
    yield maker
    await engine.dispose()


async def test_merge_preserves_stars_keys_window_and_ledger(migrated: async_sessionmaker) -> None:
    started = NOW - timedelta(days=5)
    async with migrated() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow)
        guest = await uow.users.get(guest_id)
        assert guest is not None
        guest.game_stars, guest.game_stars_out, guest.game_keys = 100, 60, 2
        guest.withdraw_started_at = started
        guest.withdraw_seen, guest.withdraw_notified = True, True
        uow.add(User(id=TG, first_name="Таня"))
        await session.flush()
        uow.add(StarMove(user_id=guest_id, amount=40, kind="topup", ref=1))
        uow.add(StarMove(user_id=guest_id, amount=60, kind="win", ref=1))
        await uow.commit()

        assert await web_guests.merge(uow, guest_id, TG) is Merged.MOVED
        await uow.commit()

        tg = await uow.users.get(TG)
        ledger = await session.scalar(
            select(func.coalesce(func.sum(StarMove.amount), 0)).where(StarMove.user_id == TG)
        )
        assert tg is not None
        assert (tg.game_stars, tg.game_stars_out, tg.game_keys) == (100, 60, 2)
        assert tg.withdraw_started_at == started
        assert tg.withdraw_seen and tg.withdraw_notified
        assert ledger == tg.game_stars


async def test_merge_keeps_telegram_existing_withdraw_window(migrated: async_sessionmaker) -> None:
    tg_started = NOW - timedelta(days=2)
    guest_started = NOW - timedelta(days=20)
    async with migrated() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow)
        guest = await uow.users.get(guest_id)
        assert guest is not None
        guest.game_stars, guest.game_stars_out, guest.game_keys = 50, 20, 1
        guest.withdraw_started_at = guest_started
        uow.add(
            User(
                id=TG,
                first_name="Таня",
                game_stars=30,
                game_stars_out=10,
                game_keys=3,
                withdraw_started_at=tg_started,
            )
        )
        await uow.commit()

        assert await web_guests.merge(uow, guest_id, TG) is Merged.MOVED
        await uow.commit()

        tg = await uow.users.get(TG)
        assert tg is not None
        assert (tg.game_stars, tg.game_stars_out, tg.game_keys) == (80, 30, 4)
        assert tg.withdraw_started_at == tg_started


async def test_web_guest_gets_no_newbie_scenario(migrated: async_sessionmaker) -> None:
    async with migrated() as session:
        uow = Uow(session)
        await uow.videos.add_links([f"https://mega.nz/g-{n}" for n in range(1, 6)])
        wheel = await uow.games.game_by_kind("wheel")
        assert wheel is not None
        wheel.enabled = True
        for scenario in await uow.scenarios.scenarios():
            await set_enabled(uow, scenario.id, True)
        guest_id = await web_guests.new_guest(uow)
        await uow.commit()

        result = await play(uow, guest_id, wheel.id, "guest-play-0001", NOW, tz=UTC)
        played = await uow.games.play_by_id(result.play_id)
        assert played is not None and played.scenario_run_id is None
        assert await uow.scenarios.run_of(guest_id) is None

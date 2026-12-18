"""Moving a guest of the site into a Telegram account, on the database the migrations build (with
its foreign keys on, as in production): a won video comes along, a played account gets no more
tries, and one Telegram account takes at most two guests."""

import asyncio
from collections.abc import AsyncIterator
from datetime import datetime
from pathlib import Path

import pytest
from aiogram import Dispatcher
from aiogram.types import Chat, Message, Update
from aiogram.types import User as TgUser
from aiohttp.test_utils import TestClient
from alembic import command
from alembic.config import Config
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.db.models.games import Game, GamePlay
from shop_bot.db.models.shop import User
from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterPlan
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests
from shop_bot.services.seed import seed
from shop_bot.services.seed_web import WEB_SCREENS
from shop_bot.services.web_guests import Merged
from shop_bot.webapp.keys import BOT
from tests.handlers.harness_calls import screen_text
from tests.webchat.conftest import BUYER

TG = 777


@pytest.fixture
async def migrated(tmp_path: Path) -> AsyncIterator[async_sessionmaker]:
    """The database as production has it: built by the migrations, foreign keys enforced."""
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


async def _won_video(uow: Uow, user_id: int, url: str, position: int = 0) -> int:
    """A video the starter plan gave `user_id` (a scenario's prize): the plan, its item, the issue."""
    link = VideoLink(url=url)
    uow.add(link)
    await uow.flush()
    uow.add(VideoStarterPlan(user_id=user_id, next_position=position + 1, target_count=1))
    await uow.flush()
    uow.add(VideoStarterItem(user_id=user_id, position=position, link_id=link.id))
    uow.add(VideoIssue(user_id=user_id, link_id=link.id))
    await uow.flush()
    return link.id


async def _no_broken_keys(uow: Uow) -> None:
    assert (await uow.session.execute(text("PRAGMA foreign_key_check"))).all() == []


async def test_a_guest_who_won_a_video_keeps_it_in_telegram(migrated: async_sessionmaker) -> None:
    async with migrated() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow)
        uow.add(User(id=TG, first_name="Таня"))
        link_id = await _won_video(uow, guest_id, "https://mega.nz/won")
        await uow.commit()

        assert await web_guests.merge(uow, guest_id, TG) is Merged.MOVED
        await uow.commit()

        issues = (await session.scalars(select(VideoIssue.user_id))).all()
        assert list(issues) == [TG]
        plan = await session.get(VideoStarterPlan, TG)
        assert plan is not None and plan.next_position == 1
        items = (
            await session.execute(select(VideoStarterItem.user_id, VideoStarterItem.link_id))
        ).all()
        assert [tuple(row) for row in items] == [(TG, link_id)]
        assert await session.get(VideoStarterPlan, guest_id) is None
        await _no_broken_keys(uow)


async def test_the_telegram_accounts_own_starter_plan_stays(migrated: async_sessionmaker) -> None:
    async with migrated() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow)
        uow.add(User(id=TG, first_name="Таня"))
        await uow.flush()
        own = await _won_video(uow, TG, "https://mega.nz/own")
        won = await _won_video(uow, guest_id, "https://mega.nz/won", position=1)
        await uow.commit()

        assert await web_guests.merge(uow, guest_id, TG) is Merged.MOVED
        await uow.commit()

        issues = (
            await session.scalars(select(VideoIssue.link_id).where(VideoIssue.user_id == TG))
        ).all()
        assert sorted(issues) == sorted([own, won])
        items = (
            await session.execute(select(VideoStarterItem.user_id, VideoStarterItem.link_id))
        ).all()
        assert [tuple(row) for row in items] == [(TG, own)]  # the plan is TG's, never a mix
        assert await session.get(VideoStarterPlan, guest_id) is None
        await _no_broken_keys(uow)


async def test_an_account_that_played_gets_no_tries_of_the_guest(
    migrated: async_sessionmaker,
) -> None:
    async with migrated() as session:
        uow = Uow(session)
        game_id = await session.scalar(select(Game.id).limit(1))
        assert game_id is not None
        guest_id = await web_guests.new_guest(uow)
        guest = await uow.users.get(guest_id)
        assert guest is not None
        guest.bonus_tries, guest.game_tries = 3, 2  # tries won in the scenario, and bought ones
        uow.add(User(id=TG, first_name="Таня", bonus_tries=1))
        await uow.flush()
        uow.add(GamePlay(user_id=TG, game_id=game_id, free=True, day="d1", request_id="r1"))
        await uow.commit()

        assert await web_guests.merge(uow, guest_id, TG) is Merged.MOVED
        await uow.commit()

        user = await uow.users.get(TG)
        assert user is not None and (user.bonus_tries, user.game_tries) == (1, 2)


async def test_a_newbie_account_gets_the_guests_tries(migrated: async_sessionmaker) -> None:
    async with migrated() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow)
        guest = await uow.users.get(guest_id)
        assert guest is not None
        guest.bonus_tries = 3
        uow.add(User(id=TG, first_name="Таня", bonus_tries=1))
        await uow.commit()

        assert await web_guests.merge(uow, guest_id, TG) is Merged.MOVED
        user = await uow.users.get(TG)
        assert user is not None and user.bonus_tries == 4


async def _guest_link(site: TestClient) -> tuple[int, str]:
    token = (await (await site.post("/w/api/guest", json={})).json())["session"]
    headers = {"Authorization": f"wcs {token}"}
    start = (await (await site.get("/w/api/me", headers=headers)).json())["telegram"]
    start = start.split("?start=", 1)[1]
    guest_id = web_guests.guest_of(site.app[BOT].token, start)
    assert guest_id is not None
    return guest_id, start


async def _telegram(dp: Dispatcher, site: TestClient, user_id: int, said: str) -> None:
    message = Message(
        message_id=1,
        date=datetime.now(),
        chat=Chat(id=user_id, type="private"),
        from_user=TgUser(id=user_id, is_bot=False, first_name="Вера"),
        text=said,
    )
    await dp.feed_update(site.app[BOT], Update(update_id=1, message=message))


async def test_a_third_guest_is_not_moved_and_the_bot_says_so(
    site: TestClient, site_dp: Dispatcher, sessionmaker: async_sessionmaker
) -> None:
    guests = [await _guest_link(site) for _ in range(web_guests.MAX_GUESTS + 1)]
    for _, start in guests[:-1]:
        await _telegram(site_dp, site, BUYER, f"/start {start}")
    calls = site.app[BOT].session.calls
    seen = len(calls)

    third, start = guests[-1]
    await _telegram(site_dp, site, BUYER, f"/start {start}")

    async with sessionmaker() as session:
        uow = Uow(session)
        record = await uow.web_chat.guest(third)
        assert record is not None and record.merged_into is None
        assert await uow.users.get(third) is not None
        assert await uow.web_chat.guests_merged_into(BUYER) == web_guests.MAX_GUESTS
    said = [screen_text(call.model_dump()) or "" for call in calls[seen:]]
    refusal = WEB_SCREENS["web_not_moved"]["text"]
    assert any(refusal in line for line in said), said


async def _merge_alone(maker: async_sessionmaker, guest_id: int, user_id: int) -> Merged:
    """One `/start web_…` as the bot runs it: its own session, committed at the end."""
    async with maker() as session:
        uow = Uow(session)
        merged = await web_guests.merge(uow, guest_id, user_id)
        await uow.commit()
        return merged


async def test_links_opened_at_once_still_move_only_two_guests(
    migrated: async_sessionmaker,
) -> None:
    async with migrated() as session:
        uow = Uow(session)
        guests = [await web_guests.new_guest(uow) for _ in range(5)]
        uow.add(User(id=TG, first_name="Таня"))
        await uow.commit()

    merged = await asyncio.wait_for(
        asyncio.gather(*(_merge_alone(migrated, guest, TG) for guest in guests)), 30
    )

    assert merged.count(Merged.MOVED) == web_guests.MAX_GUESTS
    assert merged.count(Merged.FULL) == len(guests) - web_guests.MAX_GUESTS
    async with migrated() as session:
        assert await Uow(session).web_chat.guests_merged_into(TG) == web_guests.MAX_GUESTS


async def test_a_guest_opened_by_two_accounts_at_once_gives_its_tries_once(
    migrated: async_sessionmaker,
) -> None:
    other = TG + 1
    async with migrated() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow)
        guest = await uow.users.get(guest_id)
        assert guest is not None
        guest.bonus_tries, guest.game_tries = 3, 2
        uow.add(User(id=TG, first_name="Таня"))
        uow.add(User(id=other, first_name="Оля"))
        await uow.commit()

    merged = await asyncio.wait_for(
        asyncio.gather(
            _merge_alone(migrated, guest_id, TG), _merge_alone(migrated, guest_id, other)
        ),
        30,
    )

    assert sorted(found.value for found in merged) == ["moved", "nothing"]
    async with migrated() as session:
        users = [await session.get(User, user_id) for user_id in (TG, other)]
        assert sum(user.bonus_tries or 0 for user in users if user) == 3
        assert sum(user.game_tries or 0 for user in users if user) == 2
        assert await session.get(User, guest_id) is None

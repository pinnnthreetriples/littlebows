"""Notices, repeating and one-off broadcasts, and luck reminders reach Discord users in their DMs."""

from collections.abc import AsyncIterator, Iterator
from datetime import datetime, timedelta

import pytest
from aiogram import Bot
from aiogram.methods import SendMessage
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.notices import NoticeSend
from shop_bot.db.models.shop import User
from shop_bot.db.models.videos import VideoDiscordSource, VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services import broadcast as pacing
from shop_bot.services import messenger
from shop_bot.services.games import reminder
from shop_bot.services.games.reminder import send_reminders
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import Unreachable
from shop_bot.services.notices import run_notices
from shop_bot.services.notices.rules import create, switch
from shop_bot.services.render import Rendered
from shop_bot.services.repeat import content as texts
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.unit.discord_ui.pay_fakes import FakeSender
from tests.unit.repeat_helpers import calls, make, make_due, switch_on, tick, users
from tests.unit.repeat_helpers import text as plain

DC = 1076926540429926470
DC2 = DC + 1
TG = 101
CONFIG = Settings(bot_token=TEST_TOKEN, webapp_url="https://games.test")


class RefusingSender(FakeSender):
    async def send_screen(self, user_id: int, screen: Rendered) -> None:
        raise Unreachable("DMs closed")


@pytest.fixture(autouse=True)
def fast(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pacing, "SEND_DELAY", 0.0)
    monkeypatch.setattr(reminder, "SEND_DELAY", 0.0)


@pytest.fixture
async def bot() -> AsyncIterator[Bot]:
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


@pytest.fixture
def closed() -> Iterator[None]:
    messenger.set_discord(RefusingSender())
    yield
    messenger.set_discord(None)


async def _add_users(maker: async_sessionmaker, *ids: int) -> None:
    async with maker() as session:
        for user_id in ids:
            session.add(
                User(
                    id=user_id,
                    first_name="t",
                    lang="ru",
                    platform="dc" if user_id >= 2**54 else "tg",
                    created_at=utc_now() - timedelta(days=3),
                )
            )
        await session.commit()


async def _everyone_notice(uow: Uow) -> None:
    notice = await create(uow)
    switch(notice, utc_now() - timedelta(days=1))
    notice.audience, notice.since, notice.stop_on = "all", None, []
    await uow.commit()


async def test_notice_goes_to_discord_without_a_live_timer(
    sessionmaker: async_sessionmaker, bot: Bot, sender: FakeSender
) -> None:
    await _add_users(sessionmaker, DC)
    async with sessionmaker() as session:
        uow = Uow(session)
        await _everyone_notice(uow)
        await run_notices(uow, bot, CONFIG)
        row = await session.scalar(select(NoticeSend))
    assert [uid for uid, _ in sender.sent] == [DC]
    assert row is not None and row.status == "done" and row.message_id is None
    assert not calls(bot, SendMessage)


@pytest.mark.usefixtures("closed")
async def test_notice_to_closed_dms_fails_once_and_blocks(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await _add_users(sessionmaker, DC)
    async with sessionmaker() as session:
        uow = Uow(session)
        await _everyone_notice(uow)
        await run_notices(uow, bot, CONFIG)
        await run_notices(uow, bot, CONFIG)
        row = await session.scalar(select(NoticeSend))
        user = await session.get(User, DC)
    assert row is not None and row.status == "failed"
    assert user is not None and user.blocked


async def test_repeating_broadcast_reaches_discord_and_telegram(
    sessionmaker: async_sessionmaker, bot: Bot, sender: FakeSender
) -> None:
    await users(sessionmaker, {TG: "ru"})
    await _add_users(sessionmaker, DC)
    broadcast_id = await make(sessionmaker, plain("Скидка"))
    await switch_on(sessionmaker, broadcast_id)
    await make_due(sessionmaker, broadcast_id, utc_now() - timedelta(minutes=1))
    assert await tick(sessionmaker, bot) == 1
    assert [t.text for t in calls(bot, SendMessage) if t.chat_id == TG] == ["Скидка"]
    assert [(uid, s.text, s.photo) for uid, s in sender.sent] == [(DC, "Скидка", None)]


async def test_repeating_photo_goes_through_the_bridge_and_a_bare_video_is_skipped(
    sessionmaker: async_sessionmaker, bot: Bot, sender: FakeSender
) -> None:
    await _add_users(sessionmaker, DC)
    photo = {"kind": "photo", "file_id": "AgAC", "text": "Фото", "entities": []}
    video = {"kind": "video", "file_id": "BAAD", "text": "", "entities": []}
    first, second = await make(sessionmaker, photo), await make(sessionmaker, video)
    for broadcast_id in (first, second):
        await switch_on(sessionmaker, broadcast_id)
        await make_due(sessionmaker, broadcast_id, utc_now() - timedelta(minutes=1))
    await tick(sessionmaker, bot)
    assert [(s.text, s.photo) for _, s in sender.sent] == [("Фото", "AgAC")]


def test_content_screen_shapes() -> None:
    photo = texts.screen({"kind": "photo", "file_id": "F", "text": "", "entities": []}, [])
    assert photo is not None and photo.photo == "F"
    video = texts.screen({"kind": "video", "file_id": "F", "text": "Hi", "entities": []}, [])
    assert video is not None and video.photo is None and video.text == "Hi"
    assert texts.screen({"kind": "video", "file_id": "F", "text": " ", "entities": []}, []) is None


async def test_one_off_broadcast_delivers_to_discord(bot: Bot, sender: FakeSender) -> None:
    report = await pacing.send_screens(bot, [(DC, Rendered(text="a")), (DC2, Rendered(text="b"))])
    assert (report.delivered, report.failed, report.blocked) == (2, 0, [])
    assert [uid for uid, _ in sender.sent] == [DC, DC2]


@pytest.mark.usefixtures("closed")
async def test_one_off_broadcast_counts_closed_dms_as_blocked(bot: Bot) -> None:
    report = await pacing.send_screens(bot, [(DC, Rendered(text="a"))])
    assert report.blocked == [DC] and report.delivered == 0


def test_split_and_merge() -> None:
    telegram, discord = pacing.split_by_platform([(TG, 1), (DC, 2)])
    assert telegram == [(TG, 1)] and discord == [(DC, 2)]
    merged = pacing.merge(pacing.Report(1, [TG], 2), pacing.Report(3, [DC], 4))
    assert (merged.delivered, merged.blocked, merged.failed) == (4, [TG, DC], 6)


async def test_luck_reminder_goes_to_discord_and_blocks_on_closed_dms(
    sessionmaker: async_sessionmaker, bot: Bot, sender: FakeSender, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(reminder, "local_now", lambda _c: datetime(2026, 11, 6, 11, 5))
    await _add_users(sessionmaker, DC)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("new_games_enabled", "1")  # the game is open to the players
        for n in range(2):
            link = VideoLink(url=f"https://discord.com/channels/1/2/{n + 1}")
            session.add(link)
            await uow.flush()
            session.add(
                VideoDiscordSource(link_id=link.id, guild_id=1, channel_id=2, message_id=n + 1)
            )
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        session.add(
            GamePlay(user_id=DC, game_id=game.id, free=True, day="2026-11-01", request_id="r")
        )
        await uow.commit()
        assert await send_reminders(uow, bot, CONFIG) == 1
        assert [uid for uid, _ in sender.sent] == [DC]
        await session.execute(update(User).values(luck_reminded_on=None))
        await uow.commit()
        messenger.set_discord(RefusingSender())
        assert await send_reminders(uow, bot, CONFIG) == 1
        user = await session.get(User, DC)
    messenger.set_discord(None)
    assert user is not None and user.blocked


async def test_a_discord_user_who_writes_again_is_not_blocked(
    sessionmaker: async_sessionmaker,
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.discord_users.touch(DC, None, "Dc", None)
        await uow.users.mark_blocked([DC])
        await uow.commit()
        await uow.discord_users.touch(DC, None, "Dc", None)
        user = await session.get(User, DC)
    assert user is not None and not user.blocked

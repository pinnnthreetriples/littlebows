"""Nobody waits for the database while Telegram (or the Cloud) answers to somebody else.

SQLite has one writer lock per file. At every call the bot makes, the session below writes the
way another player's spin does, without waiting: it fails when the caller left its own write
open (production would wait 5 seconds and fail with «database is locked»)."""

import asyncio
import time
from collections.abc import AsyncIterator
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
import respx
from aiogram import Bot
from aiogram.methods import GetChat, TelegramMethod
from aiogram.types import Chat
from sqlalchemy import text, update
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.base import Base
from shop_bot.db.models.newbie_pings import NewbiePing
from shop_bot.db.models.notices import NoticeSend
from shop_bot.db.models.shop import User
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.keyboards.callbacks import AdmCb, LangCb
from shop_bot.repos.uow import Uow
from shop_bot.services import day_visits, sample_intake, stars_pool, web_guests
from shop_bot.services.lifetime import utc_now
from shop_bot.services.mailru_cloud import MailruCloud
from shop_bot.services.mailru_import import import_folder
from shop_bot.services.newbie_pings import run_pings
from shop_bot.services.notices import run_notices
from shop_bot.services.notices.delivery import refresh_timers
from shop_bot.services.seed import seed
from shop_bot.services.stars_bot import StarsBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter, RecordingSession
from tests.handlers.test_notices import _rule
from tests.unit import mailru_fakes as cloud
from tests.unit.pings_fakes import newbie

OTHER = 2  # the other player


class Crowd:
    """The other player: writes now, or notes what was being asked when they could not."""

    def __init__(self, maker: async_sessionmaker) -> None:
        self.maker = maker
        self.asked: list[str] = []
        self.refused: list[str] = []
        self._one_at_a_time = asyncio.Lock()  # an edit and a button's answer go out together

    async def write(self, during: str) -> None:
        self.asked.append(during)
        async with self._one_at_a_time, self.maker() as session:
            await session.execute(text("PRAGMA busy_timeout=0"))
            try:
                await Uow(session).video_starter.lock(OTHER)
                await session.commit()
            except OperationalError:
                self.refused.append(during)
                await session.rollback()
            await session.execute(text("PRAGMA busy_timeout=5000"))

    def check(self, *expected: str) -> None:
        """Everything in `expected` was asked, and the other player was never held up."""
        assert set(expected) <= set(self.asked)
        assert self.refused == []


class CrowdedSession(RecordingSession):
    def __init__(self, crowd: Crowd) -> None:
        super().__init__()
        self.crowd = crowd

    async def make_request(self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None):
        await day_visits.drain()  # a short write of its own: nobody is asked anything inside it
        await self.crowd.write(type(method).__name__)
        if isinstance(method, GetChat):
            return Chat(id=int(method.chat_id), type="channel", title="Канал")
        return await super().make_request(bot, method, timeout)


@pytest.fixture
def config(tmp_path: Path) -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        webapp_url="https://games.test",
        samples_dir=tmp_path / "samples",
        auto_translate=False,
    )


@pytest.fixture
async def sessionmaker(tmp_path: Path) -> AsyncIterator[async_sessionmaker]:
    """The production engine: a file in WAL mode, a connection for each session."""
    engine = make_engine(f"sqlite+aiosqlite:///{tmp_path.as_posix()}/shop.db")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = make_sessionmaker(engine)
    async with maker() as session:
        await seed(session)
    yield maker
    await day_visits.drain()
    await engine.dispose()


@pytest.fixture
def crowd(sessionmaker: async_sessionmaker) -> Crowd:
    return Crowd(sessionmaker)


@pytest.fixture
async def bot(crowd: Crowd) -> AsyncIterator[Bot]:
    bot = Bot(TEST_TOKEN, session=CrowdedSession(crowd))
    yield bot
    await bot.session.close()


async def _person(maker: async_sessionmaker, user_id: int, **fields: Any) -> None:
    async with maker() as session:
        session.add(User(id=user_id, first_name="Тест", lang="ru", **fields))
        await session.commit()


async def test_a_start_and_a_language(client: Chatter, crowd: Crowd) -> None:
    client.auto_lang = None
    await client.say("/start")
    await client.press_data(LangCb(code="en").pack())
    await client.say("/start videos")
    crowd.check("SendMessage", "EditMessageText", "AnswerCallbackQuery")


async def test_a_guest_of_the_site_moves_to_telegram(
    client: Chatter, crowd: Crowd, sessionmaker: async_sessionmaker
) -> None:
    await _person(sessionmaker, USER_ID)
    async with sessionmaker() as session:
        uow = Uow(session)
        guest = await web_guests.new_guest(uow)
        await uow.commit()
    link = web_guests.adopt_link("shop_test_bot", TEST_TOKEN, guest)
    await client.say(f"/start {link.partition('start=')[2]}")
    sends = ("SendMessage", "SendRichMessage")
    assert sum(name in sends for name in crowd.asked) >= 2  # the menu and the sign-in
    crowd.check()


async def test_a_screen_of_the_panel_and_a_typed_value(admin: Chatter, crowd: Crowd) -> None:
    await admin.press_data(AdmCb(section="notices", action="new").pack())
    await admin.press_data(AdmCb(section="games", action="reminder").pack())
    await admin.press_data(AdmCb(section="starspool", action="limit").pack())
    await admin.say("1000")
    assert "Лимит сохранён" in admin.text()
    crowd.check("EditMessageText", "DeleteMessage")


async def test_a_refused_value(
    admin: Chatter, crowd: Crowd, sessionmaker: async_sessionmaker
) -> None:
    await _person(sessionmaker, USER_ID)
    await admin.press_data(AdmCb(section="users", action="card", item_id=USER_ID).pack())
    await admin.press("🎬 Выдать видео")
    await admin.say("2")  # the archive is empty: found out with the player's row locked
    assert "В архиве нет видео" in admin.text()
    crowd.check("SendMessage")


async def test_tries_and_rights_given_by_an_admin(
    admin: Chatter, crowd: Crowd, sessionmaker: async_sessionmaker
) -> None:
    await _person(sessionmaker, USER_ID)
    await admin.press_data(AdmCb(section="users", action="card", item_id=USER_ID).pack())
    await admin.press("🍀 Выдать попытки")
    await admin.say("5")
    await admin.press_data(AdmCb(section="admins", action="add").pack())
    await admin.say(str(USER_ID))
    await admin.press_data(AdmCb(section="admins", action="delok", item_id=USER_ID).pack())
    crowd.check("SetMyCommands", "DeleteMyCommands", "SendMessage")


async def test_a_channel_is_saved_and_looked_up(admin: Chatter, crowd: Crowd) -> None:
    await admin.press_data(AdmCb(section="video_sources", action="premium_change").pack())
    await admin.say("-1005555555555")
    assert "✅ Сохранено." in admin.text()
    crowd.check("GetChat", "GetChatMember")


async def test_a_sample_video_is_taken(
    admin: Chatter, crowd: Crowd, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        await sample_intake.set_wait(Uow(session), ADMIN_ID, "new", 0, time.time())
        await session.commit()
    await admin.send_video("clip")
    crowd.check("GetFile", "SendMessage")


async def test_a_notification_with_a_code(
    crowd: Crowd, bot: Bot, config: Settings, sessionmaker: async_sessionmaker
) -> None:
    await _person(sessionmaker, USER_ID)
    await _rule(sessionmaker, since=None, delay_minutes=0)
    async with sessionmaker() as session:
        hour_ago = utc_now() - timedelta(hours=1)
        await session.execute(update(User).values(created_at=hour_ago))
        await session.commit()
        await run_notices(Uow(session), bot, config)
    crowd.check("SendRichMessage")


async def test_a_timer_after_a_closed_one(
    crowd: Crowd, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await _person(sessionmaker, USER_ID)
    await _person(sessionmaker, OTHER)
    notice_id = await _rule(sessionmaker, timer=False)
    async with sessionmaker() as session:
        for user_id, message_id in ((OTHER, None), (USER_ID, 7)):  # the first has no message
            row = NoticeSend(notice_id=notice_id, user_id=user_id, message_id=message_id)
            row.status, row.shown, row.touched_at = "live", "live", utc_now()
            session.add(row)
            await session.flush()
        await session.commit()
        await refresh_timers(Uow(session), bot, utc_now())
    crowd.check("EditMessageText")


async def test_a_newbie_message_after_another(
    crowd: Crowd, bot: Bot, config: Settings, sessionmaker: async_sessionmaker
) -> None:
    now = utc_now()
    async with sessionmaker() as session:
        uow = Uow(session)
        await newbie(uow, USER_ID, created=now - timedelta(minutes=5))
        before = NewbiePing(user_id=USER_ID, kind="free_try", status="done", message_id=7)
        before.sent_at = now - timedelta(minutes=1)
        uow.add(before)
        await uow.settings.set("newbie_pings_since", (now - timedelta(hours=1)).isoformat())
        await uow.commit()
        await run_pings(uow, bot, config)
    crowd.check("DeleteMessage", "SendRichMessage")


async def test_the_pool_of_stars_bots_is_empty(
    crowd: Crowd,
    bot: Bot,
    config: Settings,
    sessionmaker: async_sessionmaker,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def full(_uow: Uow) -> int:
        return 5

    monkeypatch.setattr(stars_pool, "taken", full)
    stars = StarsBot(bot=Bot("2:full", session=RecordingSession()))
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(stars_pool.LIMIT, "1")
        await uow.settings.set("stars_bot_since", utc_now().isoformat())
        await uow.commit()
        await stars_pool.rotate(uow, stars, bot, config)
    crowd.check("SendMessage")


@respx.mock
async def test_an_import_from_the_cloud(crowd: Crowd, sessionmaker: async_sessionmaker) -> None:
    names = ("a.mp4", "b.mp4", "c.mp4")
    fake = cloud.FakeCloud({"/Видео": [cloud.file("/Видео", name) for name in names]})
    answer = fake._publish

    async def publish(request: Any) -> Any:
        await crowd.write("publish")
        return answer(request)

    fake.publish.mock(side_effect=publish)
    async with MailruCloud(cloud.LOGIN, cloud.PASSWORD) as client:
        report = await import_folder(sessionmaker, client, "/Видео")
    assert report.added == 3
    crowd.check("publish")

"""In place of a protected video the site shows the owner's screen `web_video`: the button that
opens the bot in Telegram and the button that writes to the manager."""

from collections.abc import AsyncIterator
from dataclasses import dataclass

import pytest
from aiogram import Bot
from aiogram.methods import CopyMessage, SendDocument, SendVideo
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.identity import GUEST_MIN
from shop_bot.services.seed_web import VIDEO_KEY
from shop_bot.webchat.bot import WebBot, WebSession
from shop_bot.webchat.chat import WebChat
from shop_bot.webchat.driver import scoped
from shop_bot.webchat.hub import Hub
from shop_bot.webchat.store import ChatStore
from tests.handlers.harness import TEST_TOKEN, RecordingSession

ME, GUEST = 5005, GUEST_MIN + 4242
MANAGER = "https://t.me/lbwssupport"


@dataclass
class Rig:
    bot: WebBot
    chat: WebChat
    telegram: RecordingSession

    async def send(self, user_id: int, method) -> dict:
        with scoped(user_id):
            await self.bot(method)
        return (await self.chat.history(user_id))[-1]["body"]


@pytest.fixture
async def rig(tmp_path, sessionmaker: async_sessionmaker) -> AsyncIterator[Rig]:
    async with sessionmaker() as session:
        session.add(User(id=ME, first_name="Вера", lang="ru"))
        await session.commit()
    store = ChatStore(f"sqlite+aiosqlite:///{tmp_path / 'web.db'}")
    chat = WebChat(store, Hub(), TEST_TOKEN)
    telegram = RecordingSession()
    real = Bot(TEST_TOKEN, session=telegram)
    session = WebSession(real.session, chat, sessionmaker)
    yield Rig(WebBot(TEST_TOKEN, session=session), chat, telegram)
    await store.close()


def _urls(body: dict) -> list[str]:
    return [button.get("url", "") for row in body["rows"] for button in row]


async def test_a_bought_video_goes_to_telegram_and_the_site_shows_both_ways(rig: Rig) -> None:
    body = await rig.send(ME, SendVideo(chat_id=ME, video="vid", protect_content=True))
    assert [type(c) for c in rig.telegram.calls if isinstance(c, SendVideo)] == [SendVideo]
    assert body["text"].startswith("🎬 Видео готово!") and "менеджеру" in body["text"]
    assert _urls(body) == ["https://t.me/shop_test_bot", MANAGER]
    assert body["rows"][0][0]["text"] == "📲 Открыть в Telegram"


async def test_videos_sent_together_show_the_way_once(rig: Rig) -> None:
    await rig.send(ME, SendVideo(chat_id=ME, video="one", protect_content=True))
    copy = CopyMessage(chat_id=ME, from_chat_id=-100, message_id=5, protect_content=True)
    again = await rig.send(ME, copy)
    assert again["service"] is True and again["text"] == "📨 Отправлено тебе в Telegram"


async def test_what_is_not_protected_keeps_the_plain_note(rig: Rig) -> None:
    body = await rig.send(ME, SendDocument(chat_id=ME, document="doc"))
    assert body["service"] is True


async def test_a_guest_gets_the_link_that_moves_them_to_telegram(rig: Rig) -> None:
    body = await rig.send(GUEST, SendVideo(chat_id=GUEST, video="vid", protect_content=True))
    assert not [c for c in rig.telegram.calls if isinstance(c, SendVideo)]
    assert await rig.chat.store.take_waiting(GUEST) is not None
    assert await rig.chat.store.take_waiting(GUEST) is None  # the one video
    opens, manager = _urls(body)
    assert opens.startswith("https://t.me/shop_test_bot?start=") and manager == MANAGER


async def test_without_the_screen_the_old_note_stays(
    rig: Rig, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await session.delete(await uow.screens.get(VIDEO_KEY))
        await session.commit()
    body = await rig.send(ME, SendVideo(chat_id=ME, video="vid", protect_content=True))
    assert body["service"] is True

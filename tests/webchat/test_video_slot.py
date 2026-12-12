"""A stored video is put into its «Готовим ваше видео…» message (services/video_media.py). The
page shows no videos: on the site that edit goes to Telegram, as a protected video does."""

from collections.abc import AsyncIterator
from dataclasses import dataclass

import pytest
from aiogram import Bot
from aiogram.methods import SendDocument, SendVideo
from aiogram.types import InputMediaDocument, InputMediaVideo

from shop_bot.services.identity import GUEST_MIN
from shop_bot.webchat.bot import WebBot, WebSession
from shop_bot.webchat.chat import WebChat
from shop_bot.webchat.driver import scoped
from shop_bot.webchat.guests import Adoption, GuestRoute
from shop_bot.webchat.hub import Hub
from shop_bot.webchat.store import ChatStore
from tests.handlers.harness import TEST_TOKEN, RecordingSession

GUEST, TG = GUEST_MIN + 4242, 777
WAITING = "Готовим ваше видео…"


@dataclass
class Rig:
    bot: Bot
    web: WebBot
    chat: WebChat
    telegram: RecordingSession


@pytest.fixture
async def rig(tmp_path) -> AsyncIterator[Rig]:
    store = ChatStore(f"sqlite+aiosqlite:///{tmp_path / 'web.db'}")
    chat = WebChat(store, Hub(), TEST_TOKEN)
    telegram = RecordingSession()
    bot = Bot(TEST_TOKEN, session=telegram)
    session = WebSession(bot.session, chat)
    bot.session.middleware(GuestRoute(session))
    yield Rig(bot, WebBot(TEST_TOKEN, session=session), chat, telegram)
    await store.close()


async def test_a_guests_stored_video_waits_for_telegram_and_arrives_there(rig: Rig) -> None:
    slot = await rig.bot.send_message(GUEST, WAITING, protect_content=True)
    media = InputMediaDocument(media="BQAC-file", caption="🎬 Ваше видео")
    await rig.bot.edit_message_media(media=media, chat_id=GUEST, message_id=slot.message_id)

    assert not [c for c in rig.telegram.calls if isinstance(c, SendDocument)]
    shown = await rig.chat.history(GUEST)
    assert WAITING not in [m["body"].get("text") for m in shown]
    assert shown[-1]["body"]["rows"][0][0]["url"].startswith("https://t.me/")

    await Adoption(rig.chat).adopted(rig.bot, GUEST, TG)
    sent = [c for c in rig.telegram.calls if isinstance(c, SendDocument)]
    assert [(c.chat_id, c.document, c.caption, c.protect_content) for c in sent] == [
        (TG, "BQAC-file", "🎬 Ваше видео", True)
    ]


async def test_a_telegram_users_stored_video_goes_to_their_telegram(rig: Rig) -> None:
    with scoped(TG):
        slot = await rig.web.send_message(TG, WAITING, protect_content=True)
        media = InputMediaVideo(media="BAAC-video", caption="🎬 Ваше видео")
        await rig.web.edit_message_media(media=media, chat_id=TG, message_id=slot.message_id)

    sent = [c for c in rig.telegram.calls if isinstance(c, SendVideo)]
    assert [(c.chat_id, c.video, c.protect_content) for c in sent] == [(TG, "BAAC-video", True)]
    shown = await rig.chat.history(TG)
    assert WAITING not in [m["body"].get("text") for m in shown]

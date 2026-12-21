"""«🎮 Играть» under a broadcast (services/link_buttons.py) opens the game while the owner's switch and
the wheel are on; otherwise a press shows «Идут технические работы». The admin's own link stays as
typed."""

import asyncio
from collections.abc import AsyncIterator

import pytest
from aiogram import Bot
from aiogram.methods import CopyMessage, SendMessage, SendRichMessage
from aiogram.types import InlineKeyboardMarkup
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.repeat import RepeatMessage
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services import broadcast as pacing
from shop_bot.services.repeat import runner
from tests.game_entries_state import STATES, URL, set_games
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter
from tests.unit.repeat_helpers import calls, make, users

SOON = SysCb(name="games").pack()  # the bot's games screen: closed, it says so
PLAY = [{"preset": "play"}, {"text": "Сайт", "url": f"{URL}/"}]


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}), webapp_url=URL)


@pytest.fixture(autouse=True)
async def quiet(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[None]:
    monkeypatch.setattr(pacing, "SEND_DELAY", 0.0)
    runner.RUNNING.clear()
    yield
    await runner.drain()


async def _games(maker: async_sessionmaker, switch: bool, wheel: bool) -> None:
    async with maker() as session:
        await set_games(Uow(session), switch, wheel)


def _targets(markup: object) -> list[str | None]:
    assert isinstance(markup, InlineKeyboardMarkup)
    buttons = [b for row in markup.inline_keyboard for b in row]
    return [b.web_app.url if b.web_app else b.url or b.callback_data for b in buttons]


async def _report(admin: Chatter) -> None:
    for _ in range(40):  # the broadcast runs in the background
        await asyncio.sleep(0.05)
        if any("Рассылка завершена" in (getattr(c, "text", "") or "") for c in admin.session.calls):
            return


@STATES
async def test_a_one_off_broadcast(
    admin: Chatter,
    client: Chatter,
    sessionmaker: async_sessionmaker,
    switch: bool,
    wheel: bool,
    expected: str,
) -> None:
    await _games(sessionmaker, switch, wheel)
    await client.say("/start")
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.press("📨 Разовая рассылка")
    await admin.say("Скидка 20%")
    await admin.press("🔗 Кнопки-ссылки")
    await admin.press("🎮 Играть")
    await admin.press("✏️ Своя ссылка")
    await admin.say(f"Сайт | {URL}/")  # an own link to the same address is the admin's own
    await admin.press("Готово")
    await admin.press("🚀 Отправить всем (1)")
    await admin.press("Да, отправить")
    await _report(admin)
    (copy,) = [
        c for c in admin.session.calls if isinstance(c, CopyMessage) and c.chat_id == USER_ID
    ]
    assert _targets(copy.reply_markup) == [expected or SOON, f"{URL}/"]


@STATES
async def test_a_repeating_broadcast(
    sessionmaker: async_sessionmaker,
    bot: Bot,
    switch: bool,
    wheel: bool,
    expected: str,
) -> None:
    await users(sessionmaker, {USER_ID: "ru"})
    await _games(sessionmaker, switch, wheel)
    bid = await make(sessionmaker, "Акция", interval_minutes=60)
    async with sessionmaker() as session:
        message = await session.scalar(select(RepeatMessage))
        assert message is not None
        message.buttons = PLAY
        await session.commit()
    await runner.run(sessionmaker, bot, bid, None, 0, URL)
    (sent,) = [c for c in calls(bot, SendMessage | SendRichMessage) if c.chat_id == USER_ID]
    assert _targets(sent.reply_markup) == [expected or SOON, f"{URL}/"]

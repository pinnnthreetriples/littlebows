"""Every «Играть» a player gets from the bot in Telegram opens the game while the owner's switch is on
and the wheel is on; otherwise there is none: the welcome, the reminder and its switches in the chat
(the games screen: test_games_screen.py)."""

import pytest
from aiogram import Bot
from aiogram.methods import SendMessage, SendRichMessage
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.repos.uow import Uow
from shop_bot.services.games import reminder
from shop_bot.services.games.reminder import send_reminders
from tests.game_entries_state import STATES, URL, set_games
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}), webapp_url=URL)


async def _games(maker: async_sessionmaker, switch: bool, wheel: bool) -> None:
    async with maker() as session:
        await set_games(Uow(session), switch, wheel)


def _web_apps(client: Chatter) -> list[tuple[str, str]]:
    if client.last is None or client.last.reply_markup is None:  # no button at all
        return []
    return [
        (b.text, b.web_app.url)
        for row in client.markup().inline_keyboard
        for b in row
        if b.web_app is not None
    ]


@STATES
async def test_the_welcome(
    client: Chatter, sessionmaker: async_sessionmaker, switch: bool, wheel: bool, expected: str
) -> None:
    await _games(sessionmaker, switch, wheel)
    client.auto_lang = None  # the welcome comes right after the language picked by hand
    await client.say("/start")
    await client.press("🇷🇺 Русский")
    assert _web_apps(client) == ([("🎁 Крутить бесплатно", expected)] if expected else [])
    assert client.buttons() == (["🎁 Крутить бесплатно"] if expected else []) + ["В меню"]


@STATES
async def test_the_reminder_switch_in_the_chat(
    client: Chatter, sessionmaker: async_sessionmaker, switch: bool, wheel: bool, expected: str
) -> None:
    await _games(sessionmaker, switch, wheel)
    await client.say("/start")
    await client.press_data("s:luck_remind_off:0")  # a button of an old reminder
    assert _web_apps(client) == ([("🎮 Играть", expected)] if expected else [])


@STATES
async def test_the_reminder(
    client: Chatter,
    sessionmaker: async_sessionmaker,
    config: Settings,
    bot: Bot,
    monkeypatch: pytest.MonkeyPatch,
    switch: bool,
    wheel: bool,
    expected: str,
) -> None:
    monkeypatch.setattr(reminder, "SEND_DELAY", 0.0)
    await _games(sessionmaker, switch, wheel)
    await client.say("/start")
    async with sessionmaker() as session:
        uow = Uow(session)
        game = next(g for g in await uow.games.games() if g.enabled)
        session.add(
            GamePlay(user_id=USER_ID, game_id=game.id, free=True, day="2000-01-01", request_id="o")
        )
        await uow.settings.set("luck_reminder_hour", "0")  # due at any time of the real day
        await session.commit()
        assert await send_reminders(uow, bot, config) == (1 if expected else 0)
    if not expected:
        return
    sent = [c for c in client.session.calls if isinstance(c, SendMessage | SendRichMessage)][-1]
    client.last = client.session._message_for(sent)
    assert client.text() == "🍀 Бесплатная попытка снова доступна"
    assert _web_apps(client) == [("🎮 Играть", expected)]

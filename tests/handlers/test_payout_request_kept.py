"""The request of a player who takes his stars out reaches the main admin whatever happens to the
connection, to the dossier or to the bot in that second, and its buttons work."""

import asyncio

import pytest
from aiogram import Bot
from aiogram.types import InlineKeyboardMarkup
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import jobs
from shop_bot.services.games import pay_out as pay_out_mod
from shop_bot.services.games.pay_out import DOSSIER_UNAVAILABLE, OTHERS, pay_out
from tests.flaky_telegram import Failure, FlakyTelegram, flaky, lost, server, wait
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter
from tests.outbox import MINUTE, left, pass_time, told

HELPER = 43
BUTTONS = ["✅ Отправил", "↩️ Вернуть ⭐", "⛔ Отклонить и бан"]
DOSSIER = "💳 Пополнил:"


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER))


@pytest.fixture(autouse=True)
async def player(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        session.add(User(id=USER_ID, first_name="Анна", username="anna"))
        await session.commit()


async def _pay_out(maker: async_sessionmaker, bot: Bot, config: Settings) -> None:
    async with maker() as session:
        await pay_out(Uow(session), bot, config, USER_ID, 650, "wd-req-00001")


async def _ticks(
    maker: async_sessionmaker, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The job after Telegram came back, more than once."""
    for minutes in (5, 10, 15):
        pass_time(monkeypatch, MINUTE * minutes)
        await jobs.tick(bot, maker, config)


async def _status(maker: async_sessionmaker) -> str | None:
    async with maker() as session:
        return await session.scalar(select(Payout.status))


def _buttons(telegram: FlakyTelegram, chat_id: int) -> dict[str, str]:
    """label -> what a press sends, of the one message of the chat"""
    [message] = told(telegram, chat_id)
    markup = message.reply_markup
    rows = markup.inline_keyboard if isinstance(markup, InlineKeyboardMarkup) else []
    return {b.text: b.callback_data or "" for row in rows for b in row}


@pytest.mark.parametrize("failure", [lost, server, wait])
async def test_the_request_comes_once_telegram_is_back_and_its_button_works(
    sessionmaker: async_sessionmaker,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
    admin: Chatter,
    failure: Failure,
) -> None:
    bot, telegram = flaky()
    telegram.fail("Send", failure)
    await _pay_out(sessionmaker, bot, config)
    telegram.failure = None
    await _ticks(sessionmaker, bot, config, monkeypatch)
    buttons = _buttons(telegram, ADMIN_ID)
    assert list(buttons) == BUTTONS and _buttons(telegram, HELPER) == {}
    [main], [other] = told(telegram), told(telegram, HELPER)
    assert "@anna" in main.text and "Сумма: ⭐ 650" in main.text and DOSSIER in main.text
    assert other.text == f"{main.text}\n\n{OTHERS}"
    await admin.say("/admin")
    await admin.press_data(buttons["✅ Отправил"])
    assert await _status(sessionmaker) == "sent"


async def test_the_request_that_arrived_is_not_sent_again(
    sessionmaker: async_sessionmaker, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    bot, telegram = flaky()
    await _pay_out(sessionmaker, bot, config)
    assert await left(sessionmaker) == []
    await _ticks(sessionmaker, bot, config, monkeypatch)
    assert list(_buttons(telegram, ADMIN_ID)) == BUTTONS


async def test_a_dossier_that_fails_loses_no_request(
    sessionmaker: async_sessionmaker, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def boom(*_args: object) -> None:
        raise RuntimeError("no dossier")

    monkeypatch.setattr(pay_out_mod, "build_dossier", boom)
    bot, telegram = flaky()
    telegram.fail("Send", lost)
    await _pay_out(sessionmaker, bot, config)
    telegram.failure = None
    await _ticks(sessionmaker, bot, config, monkeypatch)
    [main] = told(telegram)
    assert (
        main.text == f"💸 Вывод звёзд\n@anna (id {USER_ID})\nСумма: ⭐ 650\n\n{DOSSIER_UNAVAILABLE}"
    )
    assert list(_buttons(telegram, ADMIN_ID)) == BUTTONS


async def test_a_stop_right_after_the_withdrawal_loses_no_request(
    sessionmaker: async_sessionmaker, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The process ends between the commit of the payout and everything about the message."""

    async def stopped(*_args: object) -> None:
        raise asyncio.CancelledError

    bot, telegram = flaky()
    with monkeypatch.context() as patch, pytest.raises(asyncio.CancelledError):
        patch.setattr(pay_out_mod, "build_dossier", stopped)
        await _pay_out(sessionmaker, bot, config)
    assert await _status(sessionmaker) == "new"
    await _ticks(sessionmaker, bot, config, monkeypatch)
    [main] = told(telegram)
    assert "Сумма: ⭐ 650" in main.text and list(_buttons(telegram, ADMIN_ID)) == BUTTONS


async def test_a_withdrawal_that_was_not_written_is_not_told(
    sessionmaker: async_sessionmaker, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def locked(_uow: Uow) -> None:
        raise OperationalError("COMMIT", {}, Exception("database is locked"))

    bot, telegram = flaky()
    with monkeypatch.context() as patch, pytest.raises(OperationalError):
        patch.setattr(Uow, "commit", locked)
        await _pay_out(sessionmaker, bot, config)
    await _ticks(sessionmaker, bot, config, monkeypatch)
    assert await _status(sessionmaker) is None and telegram.calls == []

"""The player whose withdrawal is sent or returned hears of it once, whatever happens to the connection or
to the bot in that second."""

import asyncio
from collections.abc import Callable
from datetime import timedelta
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramForbiddenError
from aiogram.methods import TelegramMethod
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import jobs
from shop_bot.services.fulfil import ANNOUNCE_WINDOW
from shop_bot.services.games.pay_out import (
    ban_button,
    notify_handled,
    reject_button,
    sent_button,
    tell_payouts,
)
from shop_bot.services.lifetime import utc_now
from tests.flaky_telegram import Failure, FlakyTelegram, flaky, lost, server, wait
from tests.handlers.harness import TEST_TOKEN, USER_ID, Chatter
from tests.outbox import texts
from tests.unit.test_one_delivered_message import SlowFirst

NOTICE = "Заявка на вывод 250 ⭐ отклонена — звёзды возвращены на игровой счёт."
SENT = "✅ Вывод 250 ⭐ одобрен — звёзды отправлены."
MINUTE = timedelta(minutes=1)


@pytest.fixture(autouse=True)
def no_menus(monkeypatch: pytest.MonkeyPatch) -> None:
    """The job brings the menu's keys to the player too: not looked at here."""

    async def nothing(*_args: object) -> None: ...

    monkeypatch.setattr(jobs, "restore_menus", nothing)


@pytest.fixture
def bot() -> Bot:
    return flaky()[0]


@pytest.fixture
def telegram(bot: Bot) -> FlakyTelegram:
    assert isinstance(bot.session, FlakyTelegram)
    return bot.session


async def _payout(maker: async_sessionmaker, user_id: int = USER_ID) -> int:
    async with maker() as session:
        session.add(User(id=user_id, first_name="Анна", username="anna", lang="ru"))
        await session.flush()
        payout = Payout(user_id=user_id, amount=250, status="new", request_id=f"back-{user_id}")
        session.add(payout)
        await session.commit()
        return payout.id


@pytest.fixture
async def payout_id(sessionmaker: async_sessionmaker) -> int:
    return await _payout(sessionmaker)


async def _press(admin: Chatter, telegram: FlakyTelegram, button: str, failure: Failure) -> None:
    """The admin presses it, and Telegram cannot give the player a message."""
    await admin.say("/admin")
    telegram.fail("Send", failure)
    await admin.press_data(button)


async def _ticks(maker: async_sessionmaker, bot: Bot, config: Settings, count: int = 3) -> None:
    for _ in range(count):
        await jobs.tick(bot, maker, config)


async def _balance(maker: async_sessionmaker) -> tuple[int, int]:
    async with maker() as session:
        user = await session.get(User, USER_ID)
        assert user is not None
        return user.game_stars, user.game_stars_out


async def _returned(maker: async_sessionmaker, payout_id: int, ago: timedelta) -> None:
    """The bot stopped right after the return was written, that long ago."""
    async with maker() as session:
        uow = Uow(session)
        assert await uow.wallet.reject_payout(payout_id, utc_now() - ago, refund=True)
        await uow.commit()


def _blocked(method: TelegramMethod[Any]) -> TelegramForbiddenError:
    return TelegramForbiddenError(method, "bot was blocked by the user")


def _broken_pipe(_method: object) -> OSError:
    return ConnectionResetError("the connection broke")


@pytest.mark.parametrize("failure", [lost, server, wait, _broken_pipe])
async def test_the_player_hears_of_it_once_telegram_is_back(
    sessionmaker: async_sessionmaker,
    config: Settings,
    admin: Chatter,
    telegram: FlakyTelegram,
    payout_id: int,
    failure: Failure,
) -> None:
    await _press(admin, telegram, reject_button(payout_id), failure)
    assert admin.alerts()[-1] == "Выплата отклонена, звёзды возвращены"
    await _ticks(sessionmaker, admin.bot, config, 1)  # still down
    assert texts(telegram, USER_ID) == [] and await _balance(sessionmaker) == (250, 250)
    telegram.failure = None
    await _ticks(sessionmaker, admin.bot, config)
    assert texts(telegram, USER_ID) == [NOTICE]
    assert await _balance(sessionmaker) == (250, 250)


@pytest.mark.parametrize(
    ("button", "notice"), [(reject_button, NOTICE), (sent_button, SENT)], ids=["returned", "sent"]
)
async def test_a_player_who_was_told_is_not_told_again(
    sessionmaker: async_sessionmaker,
    config: Settings,
    admin: Chatter,
    telegram: FlakyTelegram,
    payout_id: int,
    button: Callable[[int], str],
    notice: str,
) -> None:
    await admin.say("/admin")
    await admin.press_data(button(payout_id))
    assert texts(telegram, USER_ID) == [notice]
    await admin.press_data(button(payout_id))  # pressed again
    await _ticks(sessionmaker, admin.bot, config)
    assert texts(telegram, USER_ID) == [notice]


async def test_the_job_tells_of_stars_sent_while_telegram_was_down(
    sessionmaker: async_sessionmaker,
    config: Settings,
    admin: Chatter,
    telegram: FlakyTelegram,
    payout_id: int,
) -> None:
    await _press(admin, telegram, sent_button(payout_id), lost)
    assert texts(telegram, USER_ID) == []
    telegram.failure = None
    await _ticks(sessionmaker, admin.bot, config)
    assert texts(telegram, USER_ID) == [SENT]


async def test_a_player_who_blocked_the_bot_is_tried_once(
    sessionmaker: async_sessionmaker,
    config: Settings,
    admin: Chatter,
    telegram: FlakyTelegram,
    payout_id: int,
) -> None:
    await _press(admin, telegram, reject_button(payout_id), _blocked)
    await _ticks(sessionmaker, admin.bot, config)
    assert telegram.failed.count(USER_ID) == 1


@pytest.mark.parametrize(
    ("ago", "heard"),
    [
        (timedelta(), [NOTICE]),
        (ANNOUNCE_WINDOW - MINUTE, [NOTICE]),
        (ANNOUNCE_WINDOW + MINUTE, []),
    ],
    ids=["a restart", "just in time", "too late"],
)
async def test_a_return_nobody_told_of_is_told_for_a_limited_time(
    sessionmaker: async_sessionmaker,
    config: Settings,
    bot: Bot,
    telegram: FlakyTelegram,
    payout_id: int,
    ago: timedelta,
    heard: list[str],
) -> None:
    await _returned(sessionmaker, payout_id, ago)
    await _ticks(sessionmaker, bot, config)
    assert texts(telegram, USER_ID) == heard


async def test_a_ban_after_the_return_takes_no_message_away(
    sessionmaker: async_sessionmaker,
    config: Settings,
    bot: Bot,
    telegram: FlakyTelegram,
    payout_id: int,
) -> None:
    """A banned player whose stars are returned is told at once: later is no different."""
    await _returned(sessionmaker, payout_id, timedelta())
    async with sessionmaker() as session:
        await Uow(session).users.set_banned(USER_ID, True)
        await session.commit()
    await _ticks(sessionmaker, bot, config)
    assert texts(telegram, USER_ID) == [NOTICE]


async def test_a_player_who_gets_no_stars_back_is_told_nothing(
    sessionmaker: async_sessionmaker,
    config: Settings,
    admin: Chatter,
    telegram: FlakyTelegram,
    payout_id: int,
) -> None:
    await admin.say("/admin")
    await admin.press_data(ban_button(payout_id))
    await admin.press("Да, отклонить и забанить")
    assert admin.alerts()[-1] == "Выплата отклонена, аккаунт заблокирован"
    await _ticks(sessionmaker, admin.bot, config)
    assert texts(telegram, USER_ID) == [] and await _balance(sessionmaker) == (0, 0)


async def test_the_button_and_the_job_at_the_same_moment_tell_once(
    filedb: async_sessionmaker,
) -> None:
    first, second = await _payout(filedb), await _payout(filedb, USER_ID + 1)
    for payout_id in (first, second):
        await _returned(filedb, payout_id, timedelta())
    telegram = SlowFirst()
    bot = Bot(TEST_TOKEN, session=telegram)

    async def job() -> None:
        async with filedb() as session:
            await tell_payouts(Uow(session), bot)

    async def button(payout_id: int) -> None:
        async with filedb() as session:
            await notify_handled(Uow(session), bot, payout_id)

    slow_job = asyncio.create_task(job())
    await telegram.asked.wait()  # it is at the first one and has both on its list
    await button(first)
    await button(second)
    telegram.answer.set()
    await slow_job
    await job()
    assert [texts(telegram, user_id) for user_id in (USER_ID, USER_ID + 1)] == [[NOTICE]] * 2


async def test_the_button_looks_again_when_the_job_was_quicker(filedb: async_sessionmaker) -> None:
    bot, telegram = flaky()
    payout_id = await _payout(filedb)
    async with filedb() as session, filedb() as job:
        uow = Uow(session)
        payout = await uow.wallet.reject_payout(payout_id, utc_now(), refund=True)
        await uow.commit()  # the job comes before the button gets to its message
        await tell_payouts(Uow(job), bot)
        assert payout is not None and payout.notified_at is None  # held, and older than the job
        await notify_handled(uow, bot, payout_id)
    assert texts(telegram, USER_ID) == [NOTICE]


async def test_a_message_that_breaks_stops_no_other_and_is_tried_again(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot, telegram: FlakyTelegram
) -> None:
    for user_id in (USER_ID, USER_ID + 1):
        await _returned(sessionmaker, await _payout(sessionmaker, user_id), timedelta())

    def broken(method: TelegramMethod[Any]) -> Exception:
        return RuntimeError("a bug")

    telegram.fail("Send", broken, times=1)
    await _ticks(sessionmaker, bot, config, 1)
    assert telegram.failed == [USER_ID]
    assert texts(telegram, USER_ID) == [] and texts(telegram, USER_ID + 1) == [NOTICE]
    await _ticks(sessionmaker, bot, config)
    assert texts(telegram, USER_ID) == texts(telegram, USER_ID + 1) == [NOTICE]


async def test_a_return_that_is_gone_is_told_to_nobody(uow: Uow, telegram: FlakyTelegram) -> None:
    await notify_handled(uow, Bot(TEST_TOKEN, session=telegram), 9999)
    assert telegram.calls == []

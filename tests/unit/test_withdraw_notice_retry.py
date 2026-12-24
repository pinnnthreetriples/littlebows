"""«✅ Звёзды можно вывести» is the only message of its window: a connection that broke does not lose
it, a refusal is not repeated, and a player it never reaches holds up nobody else."""

import asyncio
from collections.abc import Iterator
from datetime import datetime, timedelta
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest, TelegramForbiddenError
from aiogram.methods import TelegramMethod
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.repos import settings
from shop_bot.repos.payout_lists import PayoutListRepo
from shop_bot.repos.uow import Uow
from shop_bot.services.games import withdraw_notice
from shop_bot.services.games.new_game import SWITCH
from shop_bot.services.lifetime import utc_now
from tests.flaky_telegram import Failure, FlakyTelegram, lost, server, wait
from tests.handlers.harness import TEST_TOKEN, RecordingSession

PLAYER = 501
TICK = timedelta(seconds=30)
OLD = timedelta(days=100)
CONFIG = Settings(bot_token=TEST_TOKEN, webapp_url="https://games.test")


class Clock:
    def __init__(self) -> None:
        self.now = utc_now()


class Deaf(FlakyTelegram):
    """`failure` meets only the chats in `chats` (None: all of them)."""

    chats: set[int] | None = None

    async def make_request(
        self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None
    ) -> Any:
        if self.chats is not None and getattr(method, "chat_id", 0) not in self.chats:
            return await RecordingSession.make_request(self, bot, method, timeout)
        return await super().make_request(bot, method, timeout)


@pytest.fixture(autouse=True)
def fresh(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """The game is open to the players, and the bot has just started."""
    monkeypatch.setitem(settings.DEFAULTS, SWITCH, "1")
    monkeypatch.setattr(withdraw_notice, "SEND_DELAY", 0.0)
    _restart()
    yield
    _restart()


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> Clock:
    clock = Clock()
    monkeypatch.setattr(withdraw_notice, "utc_now", lambda: clock.now)
    return clock


@pytest.fixture
def telegram() -> Deaf:
    return Deaf()


def _restart() -> None:
    withdraw_notice._retries.forget()
    withdraw_notice._told.clear()


async def _players(maker: async_sessionmaker, count: int = 1, *, played: bool = True) -> list[int]:
    """Players who may take all their stars out: the days are over, a top-up, the wager played."""
    ids = [PLAYER + n for n in range(count)]
    all_won = {"game_stars": 10_000, "game_stars_out": 10_000}
    started = utc_now() - OLD
    async with maker() as session:
        for id_ in ids:
            session.add(
                User(id=id_, first_name="Анна", lang="ru", withdraw_started_at=started, **all_won)
            )
        await session.flush()
        for user_id in ids:
            session.add(StarMove(user_id=user_id, amount=50, kind="topup", ref=1))
            if played:
                session.add(StarMove(user_id=user_id, amount=-20_000, kind="spin", ref=1))
        await session.commit()
    return ids


async def _tick(maker: async_sessionmaker, telegram: RecordingSession) -> int:
    async with maker() as session:
        bot = Bot(TEST_TOKEN, session=telegram)
        return await withdraw_notice.send_notices(Uow(session), bot, CONFIG)


async def _ticks(
    maker: async_sessionmaker, telegram: RecordingSession, clock: Clock, during: timedelta
) -> None:
    """The job of `during`, a tick every half a minute."""
    end = clock.now + during
    while clock.now < end:
        await _tick(maker, telegram)
        clock.now += TICK


def _heard(telegram: RecordingSession, user_id: int = PLAYER) -> int:
    return len([c for c in telegram.calls if getattr(c, "chat_id", None) == user_id])


async def _marked(maker: async_sessionmaker, user_id: int = PLAYER) -> bool:
    async with maker() as session:
        user = await session.get(User, user_id)
        assert user is not None
        return user.withdraw_notified


def _refused(method: TelegramMethod[Any]) -> TelegramBadRequest:
    return TelegramBadRequest(method, "chat not found")


def _blocked(method: TelegramMethod[Any]) -> TelegramForbiddenError:
    return TelegramForbiddenError(method, "bot was blocked by the user")


def _broken_pipe(_method: object) -> OSError:
    return ConnectionResetError("the connection broke")


@pytest.mark.parametrize("failure", [lost, server, wait, _broken_pipe])
async def test_the_player_hears_of_it_once_telegram_is_back(
    sessionmaker: async_sessionmaker, telegram: Deaf, clock: Clock, failure: Failure
) -> None:
    await _players(sessionmaker)
    telegram.fail("Send", failure)
    assert await _tick(sessionmaker, telegram) == 0
    assert _heard(telegram) == 0 and not await _marked(sessionmaker)
    telegram.failure = None
    clock.now += TICK
    await _ticks(sessionmaker, telegram, clock, timedelta(minutes=10))
    assert _heard(telegram) == 1 and await _marked(sessionmaker)


@pytest.mark.parametrize("failure", [_refused, _blocked])
async def test_a_refusal_is_not_asked_again(
    sessionmaker: async_sessionmaker, telegram: Deaf, clock: Clock, failure: Failure
) -> None:
    await _players(sessionmaker)
    telegram.fail("Send", failure)
    await _tick(sessionmaker, telegram)
    asked = len(telegram.failed)
    assert asked and await _marked(sessionmaker)
    await _ticks(sessionmaker, telegram, clock, timedelta(hours=2))
    assert len(telegram.failed) == asked


@pytest.mark.parametrize("failure", [lost, wait])
async def test_those_it_never_reaches_do_not_hold_up_the_next_player(
    sessionmaker: async_sessionmaker, telegram: Deaf, clock: Clock, failure: Failure
) -> None:
    *deaf, last = await _players(sessionmaker, withdraw_notice.NOTICES_PER_TICK + 1)
    telegram.chats = set(deaf)
    telegram.fail("Send", failure)
    await _ticks(sessionmaker, telegram, clock, timedelta(minutes=11))
    assert _heard(telegram, last) == 1


async def test_a_message_that_never_goes_through_has_an_end(
    sessionmaker: async_sessionmaker, telegram: Deaf, clock: Clock
) -> None:
    """The connection may break after the message was taken: a few tries, far apart."""
    await _players(sessionmaker)
    telegram.fail("Send", lost)
    times: list[datetime] = []
    end = clock.now + timedelta(days=4)
    while clock.now < end:
        before = len(telegram.failed)
        await _tick(sessionmaker, telegram)
        times += [clock.now] * (len(telegram.failed) - before)
        clock.now += timedelta(minutes=5)
    assert len(times) == len(withdraw_notice.WAITS) + 1 and await _marked(sessionmaker)
    gaps = [later - earlier for earlier, later in zip(times, times[1:], strict=False)]
    assert gaps == list(withdraw_notice.WAITS)


async def test_telegrams_wait_spends_no_try(
    sessionmaker: async_sessionmaker, telegram: Deaf, clock: Clock
) -> None:
    await _players(sessionmaker)
    telegram.fail("Send", wait)
    await _ticks(sessionmaker, telegram, clock, timedelta(minutes=10))
    telegram.failure = None
    await _ticks(sessionmaker, telegram, clock, timedelta(minutes=1))
    assert _heard(telegram) == 1


async def test_a_telegram_that_is_down_is_asked_once_a_tick(
    sessionmaker: async_sessionmaker, telegram: Deaf, clock: Clock
) -> None:
    """Every try may last a minute, and the job's other steps wait for this one."""
    await _players(sessionmaker, withdraw_notice.NOTICES_PER_TICK)
    telegram.fail("Send", lost)
    for asked in range(1, 4):
        await _tick(sessionmaker, telegram)
        assert len(telegram.failed) == len(set(telegram.failed)) == asked
        clock.now += TICK


async def test_a_mark_the_database_did_not_take_repeats_nothing(
    sessionmaker: async_sessionmaker,
    telegram: Deaf,
    clock: Clock,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await _players(sessionmaker)

    async def locked(*_: object) -> None:
        raise OperationalError("UPDATE users", {}, Exception("database is locked"))

    with monkeypatch.context() as down:
        down.setattr(PayoutListRepo, "mark_notified", locked)
        await _ticks(sessionmaker, telegram, clock, timedelta(hours=2))
    await _ticks(sessionmaker, telegram, clock, timedelta(hours=6))
    assert _heard(telegram) == 1 and await _marked(sessionmaker)


class _Silent(RecordingSession):
    """Telegram takes the message, and the answer never comes."""

    def __init__(self) -> None:
        super().__init__()
        self.taken = asyncio.Event()

    async def make_request(
        self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None
    ) -> Any:
        await super().make_request(bot, method, timeout)
        self.taken.set()
        await asyncio.Event().wait()


async def test_a_restart_in_the_middle_of_the_send_costs_one_more_message_at_most(
    filedb: async_sessionmaker, telegram: Deaf, clock: Clock
) -> None:
    await _players(filedb)
    silent = _Silent()
    running = asyncio.create_task(_tick(filedb, silent))
    await silent.taken.wait()
    running.cancel()
    with pytest.raises(asyncio.CancelledError):
        await running
    _restart()
    await _ticks(filedb, telegram, clock, timedelta(hours=2))
    assert (_heard(silent), _heard(telegram)) == (1, 1)


async def test_a_window_that_began_meanwhile_keeps_its_own_message(
    filedb: async_sessionmaker, clock: Clock
) -> None:
    """The player took the stars out and entered the room again before Telegram's answer came."""
    await _players(filedb)

    class Busy(RecordingSession):
        async def make_request(
            self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None
        ) -> Any:
            async with filedb() as session:
                user = await session.get(User, PLAYER)
                assert user is not None
                user.withdraw_started_at = clock.now
                await session.commit()
            return await super().make_request(bot, method, timeout)

    telegram = Busy()
    await _tick(filedb, telegram)
    assert _heard(telegram) == 1 and not await _marked(filedb)


async def test_a_player_who_may_not_take_the_stars_is_not_called_and_asked_again_in_an_hour(
    sessionmaker: async_sessionmaker, telegram: Deaf, clock: Clock
) -> None:
    """The days are over but the wager is not played: «Звёзды можно вывести» would be a lie."""
    await _players(sessionmaker, played=False)
    await _ticks(sessionmaker, telegram, clock, timedelta(minutes=5))
    assert _heard(telegram) == 0 and not await _marked(sessionmaker)
    async with sessionmaker() as session:
        session.add(StarMove(user_id=PLAYER, amount=-20_000, kind="spin", ref=1))
        await session.commit()
    await _ticks(sessionmaker, telegram, clock, timedelta(minutes=50))
    assert _heard(telegram) == 0
    await _ticks(sessionmaker, telegram, clock, timedelta(minutes=10))
    assert _heard(telegram) == 1 and await _marked(sessionmaker)

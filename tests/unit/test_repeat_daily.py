"""Repeating broadcasts at a set time: weekdays, a time for a language, the shop's time zone."""

from collections.abc import AsyncIterator, Callable
from datetime import date, datetime

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import broadcast as pacing
from shop_bot.services.errors import Notice
from shop_bot.services.repeat import manage, runner
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.unit.repeat_helpers import CONFIG, make, row, slots, switch_on, texts_to, tick, users

ONE, TWO, THREE = 101, 102, 103
MONDAY = datetime(2026, 11, 9, 5, 0)  # 08:00 in Moscow; the 9th of November 2026 is a Monday


@pytest.fixture(autouse=True)
def fast(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pacing, "SEND_DELAY", 0.0)
    runner.RUNNING.clear()


@pytest.fixture
async def bot() -> AsyncIterator[Bot]:
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


@pytest.fixture
def at(monkeypatch: pytest.MonkeyPatch) -> Callable[[datetime], None]:
    """Sets what the background job takes for «now» (naive UTC)."""

    def set_clock(moment: datetime) -> None:
        monkeypatch.setattr(runner, "utc_now", lambda: moment)

    return set_clock


async def test_each_language_gets_it_at_its_own_time_in_the_shop_time_zone(
    sessionmaker: async_sessionmaker, bot: Bot, at
) -> None:
    await users(sessionmaker, {ONE: "de", TWO: None, THREE: "en"})
    bid = await make(
        sessionmaker, "Привет", mode="daily", at_time="12:00", lang_times={"de": "10:00"}
    )
    await switch_on(sessionmaker, bid, MONDAY)
    planned = await slots(sessionmaker, bid)
    # 12:00 in Moscow is 09:00 UTC, 10:00 is 07:00 UTC; nothing goes out at switch-on.
    assert planned[""].next_run_at == datetime(2026, 11, 9, 9, 0)
    assert planned["de"].next_run_at == datetime(2026, 11, 9, 7, 0)
    at(datetime(2026, 11, 9, 6, 59))
    assert await tick(sessionmaker, bot) == 0
    at(datetime(2026, 11, 9, 7, 1))
    assert await tick(sessionmaker, bot) == 1
    assert len(texts_to(bot, ONE)) == 1 and texts_to(bot, TWO) == [] == texts_to(bot, THREE)
    at(datetime(2026, 11, 9, 9, 1))
    assert await tick(sessionmaker, bot) == 1
    assert len(texts_to(bot, TWO)) == len(texts_to(bot, THREE)) == 1
    assert len(texts_to(bot, ONE)) == 1  # the German-speaking person is not written twice a day
    at(datetime(2026, 11, 10, 7, 1))
    await tick(sessionmaker, bot)
    assert len(texts_to(bot, ONE)) == 2 and len(texts_to(bot, TWO)) == 1


async def test_only_the_chosen_weekdays_send(sessionmaker, bot, at) -> None:
    await users(sessionmaker, {ONE: "ru"})
    bid = await make(
        sessionmaker,
        "Пн и пт",
        mode="daily",
        at_time="12:00",
        weekdays=[0, 4],
        delete_previous=False,
    )
    await switch_on(sessionmaker, bid, MONDAY)
    sends = []
    for day in range(9, 17):  # Monday the 9th to Monday the 16th
        at(datetime(2026, 11, day, 9, 1))
        await tick(sessionmaker, bot)
        sends.append(len(texts_to(bot, ONE)))
    assert sends == [1, 1, 1, 1, 2, 2, 2, 3]  # Mon 9th, Fri 13th, Mon 16th


async def test_switching_on_after_todays_time_waits_for_the_next_day(sessionmaker, bot, at) -> None:
    await users(sessionmaker, {ONE: "ru"})
    bid = await make(sessionmaker, "Завтра", mode="daily", at_time="12:00")
    late = datetime(2026, 11, 9, 9, 30)  # 12:30 in Moscow
    await switch_on(sessionmaker, bid, late)
    at(late)
    assert await tick(sessionmaker, bot) == 0
    assert (await slots(sessionmaker, bid))[""].next_run_at == datetime(2026, 11, 10, 9, 0)


async def test_the_day_after_the_last_day_switches_it_off(sessionmaker, bot, at) -> None:
    await users(sessionmaker, {ONE: "ru"})
    bid = await make(
        sessionmaker, "До пн", mode="daily", at_time="12:00", until_date=date(2026, 11, 9)
    )
    await switch_on(sessionmaker, bid, MONDAY)
    at(datetime(2026, 11, 9, 9, 1))
    await tick(sessionmaker, bot)  # the last day still sends
    assert texts_to(bot, ONE) == ["До пн"]
    at(datetime(2026, 11, 9, 21, 1))  # 00:01 on Tuesday in Moscow
    await tick(sessionmaker, bot)
    assert not (await row(sessionmaker, bid)).enabled
    at(datetime(2026, 11, 10, 9, 1))
    await tick(sessionmaker, bot)
    assert len(texts_to(bot, ONE)) == 1
    async with sessionmaker() as session:
        broadcast = await Uow(session).repeat.get(bid)
        assert broadcast is not None
        with pytest.raises(Notice, match="окончания"):
            await manage.switch_on(Uow(session), broadcast, datetime(2026, 11, 10, 9, 5), CONFIG.tz)


async def test_changing_the_schedule_replans_and_keeps_the_turn(sessionmaker) -> None:
    bid = await make(sessionmaker, "Один", "Два", mode="daily", at_time="12:00")
    await switch_on(sessionmaker, bid, MONDAY)
    async with sessionmaker() as session:
        uow = Uow(session)
        broadcast = await uow.repeat.get(bid)
        assert broadcast is not None
        (await uow.repeat.slots(bid))[0].cursor = 1  # one message already went
        broadcast.lang_times = {"de": "10:00", "fr": "11:00"}
        await manage.plan(uow, broadcast, MONDAY, CONFIG.tz)
        await uow.commit()
    planned = await slots(sessionmaker, bid)
    assert sorted(planned) == ["", "de", "fr"]
    assert {slot.cursor for slot in planned.values()} == {1}  # the new groups go on in turn
    async with sessionmaker() as session:
        uow = Uow(session)
        broadcast = await uow.repeat.get(bid)
        assert broadcast is not None
        broadcast.lang_times = {}
        broadcast.mode = "interval"
        await manage.plan(uow, broadcast, MONDAY, CONFIG.tz)
        await uow.commit()
    assert sorted(await slots(sessionmaker, bid)) == [""]
    # A paused broadcast plans nothing but keeps its turn.
    async with sessionmaker() as session:
        uow = Uow(session)
        broadcast = await uow.repeat.get(bid)
        assert broadcast is not None
        await manage.switch_off(uow, broadcast, MONDAY, CONFIG.tz)
        await uow.commit()
    (slot,) = (await slots(sessionmaker, bid)).values()
    assert slot.next_run_at is None and slot.cursor == 1

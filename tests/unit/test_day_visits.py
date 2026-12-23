"""Who came on which shop day (services/day_visits.py): one row a person a day for each place, the
day being the shop's (Moscow), whatever repeats, comes at once or fails."""

import asyncio
import logging
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.db.models.visits import DayVisit
from shop_bot.repos.day_visits import BOT, GAME, SITE, DayVisitRepo
from shop_bot.repos.uow import Uow
from shop_bot.services import day_visits
from shop_bot.services.seed import seed
from shop_bot.services.seed_data import DAY_VISITS_SINCE

MOSCOW = ZoneInfo("Europe/Moscow")
EVENING = datetime(2026, 12, 23, 20, 59, 59, tzinfo=UTC)  # 23:59:59 in Moscow
MIDNIGHT = EVENING + timedelta(seconds=1)  # 00:00 of the 24th there, still the 23rd in UTC


@pytest.fixture
async def people(filedb: async_sessionmaker) -> async_sessionmaker:
    """The production engine, foreign keys on, with two people."""
    async with filedb() as session:
        session.add_all([User(id=1, first_name="Аня"), User(id=2, first_name="Боря")])
        await session.commit()
    return filedb


async def rows(maker: async_sessionmaker) -> list[tuple[int, str, str, datetime]]:
    async with maker() as session:
        found = await session.scalars(
            select(DayVisit).order_by(DayVisit.user_id, DayVisit.day, DayVisit.place)
        )
        return [(row.user_id, row.day, row.place, row.first_at) for row in found]


def naive(moment: datetime) -> datetime:
    return moment.replace(tzinfo=None)


async def test_the_day_changes_at_midnight_in_moscow(people: async_sessionmaker) -> None:
    day_visits.came(people, MOSCOW, 1, BOT, EVENING)
    day_visits.came(people, MOSCOW, 1, BOT, MIDNIGHT)
    await day_visits.drain()
    assert await rows(people) == [
        (1, "2026-12-23", BOT, naive(EVENING)),
        (1, "2026-12-24", BOT, naive(MIDNIGHT)),
    ]


async def test_a_day_has_one_row_for_each_person_and_place(people: async_sessionmaker) -> None:
    for minutes in range(0, 50, 10):
        for person, place in ((1, BOT), (1, GAME), (1, SITE), (2, BOT)):
            now = MIDNIGHT + timedelta(minutes=minutes)
            day_visits.came(people, MOSCOW, person, place, now)
    await day_visits.drain()
    first = naive(MIDNIGHT)  # the first time of the day stays
    assert await rows(people) == [
        (1, "2026-12-24", BOT, first),
        (1, "2026-12-24", GAME, first),
        (1, "2026-12-24", SITE, first),
        (2, "2026-12-24", BOT, first),
    ]


async def test_only_the_first_of_the_day_asks_the_database(
    people: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    asked: list[int] = []
    real = DayVisitRepo.add

    async def counted(self: DayVisitRepo, user_id: int, *rest: Any) -> None:
        asked.append(user_id)
        await real(self, user_id, *rest)

    monkeypatch.setattr(DayVisitRepo, "add", counted)
    for _ in range(100):  # requests that came together
        day_visits.came(people, MOSCOW, 1, GAME, MIDNIGHT)
    await day_visits.drain()
    day_visits.came(people, MOSCOW, 1, GAME, MIDNIGHT + timedelta(hours=5))
    await day_visits.drain()
    assert asked == [1]


async def test_writes_of_several_processes_at_once_make_one_row(
    people: async_sessionmaker,
) -> None:
    """A deploy: the memory of the old process and of the new one do not know each other."""

    async def write(n: int) -> None:
        async with people() as session:
            uow = Uow(session)
            at = naive(MIDNIGHT + timedelta(seconds=n))
            await uow.day_visits.add(1, "2026-12-24", BOT, at)
            await uow.commit()

    await asyncio.gather(*(write(n) for n in range(12)))
    [(person, day, place, _)] = await rows(people)
    assert (person, day, place) == (1, "2026-12-24", BOT)


async def test_a_restart_on_the_same_day_keeps_the_first_time(
    people: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    day_visits.came(people, MOSCOW, 1, BOT, MIDNIGHT)
    await day_visits.drain()
    monkeypatch.setattr(day_visits, "TODAY", day_visits.Today())
    day_visits.came(people, MOSCOW, 1, BOT, MIDNIGHT + timedelta(hours=9))
    await day_visits.drain()
    assert await rows(people) == [(1, "2026-12-24", BOT, naive(MIDNIGHT))]


async def test_a_failed_write_is_logged_and_the_next_action_writes_it(
    people: async_sessionmaker, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    async def locked(*_args: object) -> None:
        raise OperationalError("INSERT", {}, Exception("database is locked"))

    with monkeypatch.context() as broken, caplog.at_level(logging.WARNING):
        broken.setattr(DayVisitRepo, "add", locked)
        day_visits.came(people, MOSCOW, 1, BOT, MIDNIGHT)
        await day_visits.drain()
    assert "Could not record that 1 came to the bot" in caplog.text and not await rows(people)
    later = MIDNIGHT + timedelta(minutes=1)
    day_visits.came(people, MOSCOW, 1, BOT, later)
    await day_visits.drain()
    assert await rows(people) == [(1, "2026-12-24", BOT, naive(later))]


async def test_waiting_for_a_write_that_has_just_ended_ends_too() -> None:
    """`drain` may begin between the end of a write and its leaving the list."""
    write = asyncio.create_task(asyncio.sleep(0))
    await write
    day_visits._tasks.add(write)
    write.add_done_callback(day_visits._tasks.discard)  # runs at the loop's next turn
    await day_visits.drain()
    assert not day_visits._tasks


async def test_a_stranger_is_written_once_they_have_an_account(
    people: async_sessionmaker,
) -> None:
    day_visits.came(people, MOSCOW, 3, BOT, MIDNIGHT)
    await day_visits.drain()
    assert await rows(people) == []
    async with people() as session:
        session.add(User(id=3, first_name="Вера"))
        await session.commit()
    day_visits.came(people, MOSCOW, 3, BOT, MIDNIGHT)
    await day_visits.drain()
    assert [row[0] for row in await rows(people)] == [3]


async def test_the_first_start_notes_since_when_it_is_known(
    sessionmaker: async_sessionmaker,
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        since = await day_visits.recorded_since(uow)
        assert since is not None and since.tzinfo is None
        await seed(session)  # every later start: the first moment stays
        assert await uow.settings.get(DAY_VISITS_SINCE, fresh=True) == since.isoformat()


def test_back_is_a_later_shop_day_than_the_one_they_joined_on() -> None:
    joined = naive(EVENING)
    assert day_visits.came_back(naive(MIDNIGHT), joined, MOSCOW)
    assert not day_visits.came_back(joined, joined - timedelta(hours=20), MOSCOW)
    assert not day_visits.came_back(joined, None, MOSCOW)

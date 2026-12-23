"""Who comes, even to look around only: one row a person a shop day for each place (the bot, the
game, the site), for «👣 Заходили» of the statistics (handlers/admin/stats_came.py).

`came` is called where a person has just done something: their update in the bot
(middlewares/context.py), their request of the game (webapp/middleware.py), their page of the site
(webchat/routes.py). It never waits for the database and never fails: the first visit of the day is
written in the background, the later ones are known from memory. A write that failed (a locked
database) is forgotten, so the person's next action writes it; a restart forgets the day, and the
table's key keeps the row single."""

import asyncio
import logging
from dataclasses import dataclass
from datetime import UTC, date, datetime, tzinfo
from zoneinfo import ZoneInfo

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.funnel import local_day
from shop_bot.services.seed_data import DAY_VISITS_SINCE

logger = logging.getLogger(__name__)
_tasks: set[asyncio.Task[None]] = set()  # the loop itself keeps only a weak reference


class Today:
    """Who is written down already on the current shop day, and where."""

    def __init__(self) -> None:
        self._day: date | None = None
        self._seen: set[tuple[int, str]] = set()

    def first(self, day: date, user_id: int, place: str) -> bool:
        """True the first time the person comes to the place on this day."""
        if day != self._day:
            self._day, self._seen = day, set()
        if (user_id, place) in self._seen:
            return False
        self._seen.add((user_id, place))
        return True

    def forget(self, user_id: int, place: str) -> None:
        self._seen.discard((user_id, place))


TODAY = Today()


def came(
    maker: async_sessionmaker, tz: tzinfo, user_id: int, place: str, now: datetime | None = None
) -> None:
    """The person did something in the place just now."""
    moment = datetime.now(UTC) if now is None else now
    day = moment.astimezone(tz).date()
    if not TODAY.first(day, user_id, place):
        return
    at = moment.astimezone(UTC).replace(tzinfo=None)
    task = asyncio.create_task(_write(maker, user_id, day, place, at))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


async def _write(
    maker: async_sessionmaker, user_id: int, day: date, place: str, at: datetime
) -> None:
    try:
        async with maker() as session:
            uow = Uow(session)
            if await uow.users.get(user_id) is None:  # they have not started the shop bot yet
                TODAY.forget(user_id, place)
                return
            await uow.day_visits.add(user_id, day.isoformat(), place, at)
            await uow.commit()
    except SQLAlchemyError as error:
        TODAY.forget(user_id, place)
        logger.warning("Could not record that %s came to the %s: %s", user_id, place, error)


async def drain() -> None:
    """Waits for the writes that are still running, before their database is closed. Not `gather`:
    for tasks that have just ended it returns at once, and the loop would never let them leave."""
    while _tasks:
        await asyncio.wait(_tasks)


async def recorded_since(uow: Uow) -> datetime | None:
    """When the visits began to be recorded (naive UTC): what was before is not known."""
    raw = await uow.settings.get(DAY_VISITS_SINCE)
    return datetime.fromisoformat(raw) if raw else None


def unknown(span: Span, since: datetime | None) -> bool:
    """The whole span is before the recording began: there is no number for it, not even zero."""
    return since is not None and span.until is not None and span.until <= since


def partial(span: Span, since: datetime | None) -> bool:
    """The span began before the recording did: its numbers are of its later days only."""
    return since is not None and (span.since is None or span.since < since)


def came_back(at: datetime, joined: datetime | None, tz: ZoneInfo) -> bool:
    """The person who came `at` had joined on an earlier shop day."""
    return joined is not None and local_day(at, tz) > local_day(joined, tz)


@dataclass(frozen=True)
class Came:
    """The people who came in a span; `returned`: of them, those who came on a day after the one
    they joined."""

    people: int
    returned: int

    @property
    def first_day_only(self) -> int:
        return self.people - self.returned


async def came_in(uow: Uow, span: Span, tz: ZoneInfo) -> Came:
    rows = await uow.day_visits.last_and_joined(span)
    return Came(len(rows), sum(came_back(last, joined, tz) for last, joined in rows))

"""The hidden limits of the free game around the database: the owner's caps (settings), the
player's numbers for one play, and the owner's weekly summary. The rules are policy.py's.

Times: a play's `now` is shop time (daily.py); `game_plays.created_at` is UTC. `Moment` turns the
one into the bounds of the other: the last 7 days, the shop day and the week from Monday 00:00
shop time, and which day of that week it is (the budget opens day by day, policy.allowance)."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta, tzinfo

from shop_bot.db.models.games import GamePrize
from shop_bot.repos.game_limits import Winner
from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT, Caps, Odds, Standing, allowance, odds

KEYS = {
    "week_videos": "game_week_video_cap",
    "day_tries": "game_day_bonus_cap",
    "week_budget": "game_week_video_budget",
}
WEEK = timedelta(days=7)
TOP = 5


def _utc(local: datetime, tz: tzinfo) -> datetime:
    return local.replace(tzinfo=tz).astimezone(UTC).replace(tzinfo=None)


@dataclass(frozen=True)
class Moment:
    """A moment and the bounds the limits count from, all naive UTC like `created_at`."""

    utc: datetime
    day_start: datetime  # 00:00 shop time today
    week_start: datetime  # Monday 00:00 shop time
    week_day: int  # Monday 0 … Sunday 6, shop time

    @property
    def week_ago(self) -> datetime:
        return self.utc - WEEK

    @classmethod
    def of(cls, now: datetime, tz: tzinfo) -> "Moment":
        """`now` is naive shop time in `tz`."""
        midnight = datetime.combine(now.date(), datetime.min.time())
        monday = midnight - timedelta(days=now.weekday())
        return cls(_utc(now, tz), _utc(midnight, tz), _utc(monday, tz), now.weekday())

    @classmethod
    def at(cls, utc_now: datetime, tz: tzinfo) -> "Moment":
        """From an aware moment (the admin screens' `datetime.now(UTC)`)."""
        return cls.of(utc_now.astimezone(tz).replace(tzinfo=None), tz)


async def caps(uow: Uow) -> Caps:
    values = {field: max(await uow.settings.get_int(key), 0) for field, key in KEYS.items()}
    return Caps(**values)


async def play_odds(
    uow: Uow, prizes: Sequence[GamePrize], user_id: int, source: str, moment: Moment
) -> Odds:
    """The weights of one play's draw. A bought try reads nothing: it has no limits."""
    if source == BOUGHT:
        return odds(prizes, Standing(source), Caps())
    limits = await caps(uow)
    videos = tries = budget = 0
    if limits.week_videos or limits.day_tries:
        videos, tries = await uow.game_limits.player(user_id, moment.week_ago, moment.day_start)
    if limits.week_budget:
        budget = await uow.game_limits.watched_videos(moment.week_start)
    return odds(prizes, Standing(source, videos, tries, budget, moment.week_day), limits)


@dataclass(frozen=True)
class Summary:
    """The owner's last 7 days of the limits."""

    caps: Caps
    by_source: dict[str, int]  # videos by the try spent
    capped_plays: int
    budget_used: int  # this week, from Monday
    budget_today: int  # what the budget allows up to today (policy.allowance); 0: no budget
    winners: list[Winner]


async def summary(uow: Uow, moment: Moment) -> Summary:
    repo, limits = uow.game_limits, await caps(uow)
    return Summary(
        limits,
        await repo.videos_by_source(moment.week_ago),
        await repo.capped_plays(moment.week_ago),
        await repo.watched_videos(moment.week_start),
        allowance(limits.week_budget, moment.week_day),
        await repo.top_winners(moment.week_ago, TOP),
    )


async def set_cap(uow: Uow, field: str, value: int) -> None:
    """One of the caps (a key of KEYS); 0 is no limit."""
    await uow.settings.set(KEYS[field], str(max(value, 0)))

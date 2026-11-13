"""The daily streak of the free game: a player who uses a free try on consecutive shop days gets a
bonus try (`users.bonus_tries`) on the 3rd and the 7th day in a row, then every 7 days the same
way: days 3, 7, 10, 14, 17, 21 … (`rewarded`). A day counts once, whatever games were played
on it; a missed day starts the streak again.

The try is given inside the play's transaction, by the day's first free play (`award`), and is
recorded on that play (`game_plays.streak_tries`), so a replayed request gives nothing new. It is
a bonus try: the hidden limits (policy.py) hold for its play as for any won try. It is not a
prize, so the daily cap of won tries (limits.py, `tries_count`) does not count it.
Switch: `game_streak_bonus_enabled` (the owner's, «🍀 Зона удачи»)."""

from dataclasses import dataclass
from datetime import date, datetime, timedelta

from shop_bot.repos.uow import Uow
from shop_bot.services.games.editor import STREAK as ENABLED

REWARD = 1  # bonus tries a rewarded day gives
FIRST, CYCLE = 3, 7  # rewarded days: the 3rd, the 7th, then the same every 7 days
ACTIVE = 3  # the owner sees players whose streak is at least this long


def rewarded(length: int) -> bool:
    """A streak of `length` days gets the bonus today: 3, 7, 10, 14, 17, 21 …"""
    return length >= FIRST and length % CYCLE in (FIRST % CYCLE, 0)


def length_on(days: list[str] | set[str], day: str) -> int:
    """How many days in a row end with `day`, counting `day` itself as played."""
    have, current, length = set(days), date.fromisoformat(day), 1
    while (current - timedelta(days=1)).isoformat() in have:
        current -= timedelta(days=1)
        length += 1
    return length


async def award(uow: Uow, user_id: int, day: str) -> int:
    """Bonus tries for the free play the user makes now on `day` (before it is recorded): only
    the day's first free play can get them. Adds them to the user's won tries."""
    if not await uow.settings.get_bool(ENABLED):
        return 0
    days = await uow.game_streak.free_days(user_id)
    if day in days or not rewarded(length_on(days, day)):
        return 0
    await uow.users.add_tries(user_id, REWARD, bonus=True)
    return REWARD


async def days_of(uow: Uow, user_id: int, day: str) -> int:
    """The streak a free play on `day` (recorded already) made."""
    days = [d for d in await uow.game_streak.free_days(user_id) if d <= day]
    return length_on(days, day)


@dataclass(frozen=True)
class StreakStats:
    active: int  # players whose streak (ending today or yesterday) is at least ACTIVE days
    tries: int  # bonus tries the streak gave in the period


def _active(days: set[str], today: date) -> bool:
    yesterday = today - timedelta(days=1)
    for end in (today, yesterday):
        if end.isoformat() in days and length_on(days, end.isoformat()) >= ACTIVE:
            return True
    return False


async def stats(uow: Uow, today: str, since: datetime) -> StreakStats:
    """Active streaks on the shop day `today`, and the streak's tries since `since` (UTC)."""
    day = date.fromisoformat(today)
    recent = await uow.game_streak.recent_days((day - timedelta(days=ACTIVE)).isoformat())
    active = sum(1 for days in recent.values() if _active(days, day))
    return StreakStats(active, await uow.game_streak.tries_given(since))

"""The daily streak of the free game: a player who uses a free try on consecutive shop days gets a
gift every day, a round of seven (`ROUND`), then the same round again:

- 1st, 2nd and 6th: stars, to be taken out like the won ones (owner 2026-12-25);
- 3rd and 5th: a bonus try (`users.bonus_tries`);
- 4th: a coupon, a percent off regular videos for 24 hours (game_discount.py);
- 7th: a key of the secret room.

A day counts once, whatever games were played on it; a missed day starts the streak again.

The gift is given inside the play's transaction, by the day's first free play (`gift_for`, then
`give` once the play is recorded), and is written on that play (`game_plays.streak_gift`), so a
replayed request gives nothing new. A try is a bonus try: the hidden limits (policy.py) hold for
its play as for any won try. It is not a prize, so the daily cap of won tries (limits.py,
`tries_count`) does not count it.
Switch: `game_streak_bonus_enabled` (the owner's, «🍀 Зона удачи»)."""

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any

from shop_bot.db.models.games import GamePlay
from shop_bot.repos.uow import Uow
from shop_bot.services.game_discount import HOURS, grant
from shop_bot.services.games.editor import STREAK as ENABLED

TRY, KEY, COUPON_GIFT, STARS = "try", "key", "coupon", "stars"
ACTIVE = 3  # the owner sees players whose streak is at least this long
LEDGER = "streak"


@dataclass(frozen=True)
class Gift:
    kind: str
    amount: int  # tries, keys, percent or stars


# The gifts of a round, from its first day.
ROUND = (
    Gift(STARS, 10),
    Gift(STARS, 15),
    Gift(TRY, 1),
    Gift(COUPON_GIFT, 25),
    Gift(TRY, 1),
    Gift(STARS, 25),
    Gift(KEY, 1),
)


def length_on(days: list[str] | set[str], day: str) -> int:
    """How many days in a row end with `day`, counting `day` itself as played."""
    have, current, length = set(days), date.fromisoformat(day), 1
    while (current - timedelta(days=1)).isoformat() in have:
        current -= timedelta(days=1)
        length += 1
    return length


async def gift_for(uow: Uow, user_id: int, day: str) -> Gift | None:
    """What the free play the user makes now on `day` (before it is recorded) gets for the
    streak: only the day's first free play gets it."""
    if not await uow.settings.get_bool(ENABLED):
        return None
    days = await uow.game_streak.free_days(user_id)
    if day in days:
        return None
    return ROUND[(length_on(days, day) - 1) % len(ROUND)]


def columns(gift: Gift | None) -> dict[str, Any]:
    """The gift as the play's row keeps it."""
    if gift is None:
        return {}
    tries = gift.amount if gift.kind == TRY else 0
    return {
        "streak_tries": tries,
        "streak_gift": gift.kind,
        "streak_amount": gift.amount,
    }


def gift_json(
    gift: Gift | None,
    given: datetime,
    now: datetime,
    *,
    ends_at: datetime | None = None,
    resolved: bool = False,
) -> dict[str, Any] | None:
    """The gift for the page; a coupon tells the actual seconds `left`. When `resolved` is True,
    `ends_at is None` means no usable coupon remains for this gift (`left = 0`, never falling back
    to `given + 24h`). `given`, `now`: UTC."""
    if gift is None:
        return None
    body: dict[str, Any] = {"kind": gift.kind, "amount": gift.amount}
    if gift.kind == COUPON_GIFT:
        if resolved:
            body["left"] = 0 if ends_at is None else max(0, int((ends_at - now).total_seconds()))
        else:
            end = ends_at if ends_at is not None else given + timedelta(hours=HOURS)
            body["left"] = max(0, int((end - now).total_seconds()))
    return body


def coupon_of(gift: Gift | None) -> int:
    """The percent of the discount the gift is; 0: it is none."""
    return gift.amount if gift is not None and gift.kind == COUPON_GIFT else 0


async def give(uow: Uow, play: GamePlay, gift: Gift, now: datetime) -> None:
    """Gives the player of the recorded `play` the gift (`now` is UTC); the caller commits."""
    if gift.kind == TRY:
        await uow.users.add_tries(play.user_id, gift.amount, bonus=True, kind=LEDGER, ref=play.id)
    elif gift.kind == KEY:
        await uow.wallet.add_keys(play.user_id, gift.amount, kind=LEDGER, ref=play.id)
    elif gift.kind == STARS:
        await uow.wallet.change(play.user_id, gift.amount, LEDGER, play.id)
    else:
        await grant(uow, play, gift.amount, now, prize=False)


async def days_of(uow: Uow, user_id: int, day: str | None) -> int:
    """The streak a free play on `day` (recorded already) made. None: a guest's play that gave its
    day up to the account's own (web_guests.py). The page shows it only while it is fresh, so its
    day is the last one the account played."""
    days = await uow.game_streak.free_days(user_id)
    day = day or next(iter(days), None)
    return length_on([d for d in days if d <= day], day) if day else 0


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

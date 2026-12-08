"""The hidden limits of the free game: with what weight each prize is drawn in one play.

The players see the same prizes and chances whatever happens here (view.py shows `weight`): only
the draw changes, so a capped player's wheel looks the same and stops on the same sectors.

A play that spends the day's free try or a won one («free», «bonus») draws by `weight`, except:

- `video_week`: a prize of videos that would take the player's videos won from such plays in the
  last 7 days over `Caps.week_videos` gets weight 0 (at the cap, every prize of videos does);
- `bonus_day`: a prize of tries that would take the tries won from such plays today over
  `Caps.day_tries` gets weight 0;
- `budget`: a prize of videos that would take the videos all the players got from such plays this
  week (from Monday 00:00 shop time) over today's allowance gets weight 0, for everyone. The
  allowance grows through the week: on day d (Monday 0 … Sunday 6) it is
  ceil(`Caps.week_budget` × (d + 1) / 7), so the budget is not gone on Monday and what a day
  did not use carries over to the next ones; on Sunday it is the whole budget.

The weight a limit takes from a prize goes to the tier's empty prize (GamePrize.empty; a discount
is not one): the other prizes keep exactly the chance they had, so a capped player wins neither
tries nor discounts more often. A discount has no limit of its own.
With no empty prize the rest share it by their weights.

A play that spends a bought try draws by `paid_weight` and has no limits; a prize of weight 0 (0%
on the players' wheel) never comes out with it either. A cap of 0 is no limit. When nothing is
left at all the play falls back to the empty prize (roll.pick_prize). Pure: no database here."""

from collections.abc import Sequence
from dataclasses import dataclass

from shop_bot.db.models.games import GamePrize

VIDEO_WEEK, BONUS_DAY, BUDGET = "video_week", "bonus_day", "budget"
BOUGHT = "bought"


@dataclass(frozen=True)
class Caps:
    """The owner's limits (settings game_week_video_cap, game_day_bonus_cap,
    game_week_video_budget); 0 is no limit."""

    week_videos: int = 0
    day_tries: int = 0
    week_budget: int = 0


@dataclass(frozen=True)
class Standing:
    """The play's try and what free and won plays gave so far."""

    source: str  # «free», «bonus» or «bought»
    videos_week: int = 0  # videos this player won in the last 7 days
    tries_today: int = 0  # tries this player won on the shop day
    budget_used: int = 0  # videos all the players won this week, from Monday
    week_day: int = 6  # Monday 0 … Sunday 6 in shop time: how much of the budget is open


@dataclass(frozen=True)
class Odds:
    weights: tuple[int, ...]  # one per prize, in the order of the prizes
    capped: tuple[str, ...] = ()  # the limits that took a prize out of the draw


def _left(cap: int, used: int) -> int | None:
    """What a limit still allows; None: no limit."""
    return max(cap - used, 0) if cap > 0 else None


def allowance(budget: int, week_day: int) -> int:
    """The part of the weekly budget open on `week_day` (Monday 0 … Sunday 6), counted from
    Monday: ceil(budget × (d + 1) / 7). 0 stays 0 (no limit)."""
    return -(-budget * (min(max(week_day, 0), 6) + 1) // 7)


def paid_weight(prize: GamePrize) -> int:
    """The weight a bought try draws the prize with: never above 0 when the players see it at 0%."""
    return max(prize.paid_weight or 0, 0) if (prize.weight or 0) > 0 else 0


def _empty(prizes: Sequence[GamePrize]) -> int | None:
    """The index of the tier's empty prize (one the players see with a chance, if any)."""
    empty = [i for i, p in enumerate(prizes) if p.empty]
    shown = [i for i in empty if (prizes[i].weight or 0) > 0]
    return (shown or empty or [None])[0]


def _amount(prize: GamePrize, of_videos: bool) -> int:
    """The videos (or the tries) the prize gives."""
    return (prize.videos_count if of_videos else prize.tries_count) or 0


def odds(prizes: Sequence[GamePrize], standing: Standing, caps: Caps) -> Odds:
    """The weight each prize is drawn with in this play, and which limits took prizes out."""
    if standing.source == BOUGHT:
        return Odds(tuple(paid_weight(p) for p in prizes))
    budget = allowance(caps.week_budget, standing.week_day)
    limits = (
        (VIDEO_WEEK, _left(caps.week_videos, standing.videos_week), True),
        (BUDGET, _left(budget, standing.budget_used), True),
        (BONUS_DAY, _left(caps.day_tries, standing.tries_today), False),
    )
    weights: list[int] = []
    fired: list[str] = []
    taken = 0
    for prize in prizes:
        weight = max(prize.weight or 0, 0)
        over = [
            name
            for name, left, of_videos in limits
            if left is not None and _amount(prize, of_videos) > left
        ]
        if weight and over:
            taken += weight
            weight = 0
            fired += [name for name in over if name not in fired]
        weights.append(weight)
    empty = _empty(prizes)
    if taken and empty is not None:
        weights[empty] += taken
    return Odds(tuple(weights), tuple(fired))

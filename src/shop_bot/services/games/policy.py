"""The hidden limits of the free game: with what weight each prize is drawn in one play.

The players see the same prizes and chances whatever happens here (view.py shows `weight`): only
the draw changes, so a capped player's wheel looks the same and stops on the same sectors.

A play that spends the day's free try or a won one («free», «bonus») draws by `weight`, except:

- `video_week`: a prize of videos that would take the player's videos won from such plays in the
  last 7 days over `Caps.week_videos` gets weight 0 (at the cap, every prize of videos does);
- `bonus_day`: a prize of tries that would take the tries won from such plays today over
  `Caps.day_tries` gets weight 0;
- `budget`: a prize of videos that would take the videos all the players got from such plays this
  calendar week over `Caps.week_budget` gets weight 0, for everyone.

A play that spends a bought try draws by `paid_weight` and has no limits. A cap of 0 is no limit.
What is left is drawn by its weights; the empty prize takes the rest. When nothing is left at all
the play falls back to the empty prize (roll.pick_prize). Pure: no database here."""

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
    budget_used: int = 0  # videos all the players won this calendar week


@dataclass(frozen=True)
class Odds:
    weights: tuple[int, ...]  # one per prize, in the order of the prizes
    capped: tuple[str, ...] = ()  # the limits that took a prize out of the draw


def _left(cap: int, used: int) -> int | None:
    """What a limit still allows; None: no limit."""
    return max(cap - used, 0) if cap > 0 else None


def _amount(prize: GamePrize, of_videos: bool) -> int:
    """The videos (or the tries) the prize gives."""
    return (prize.videos_count if of_videos else prize.tries_count) or 0


def odds(prizes: Sequence[GamePrize], standing: Standing, caps: Caps) -> Odds:
    """The weight each prize is drawn with in this play, and which limits took prizes out."""
    if standing.source == BOUGHT:
        return Odds(tuple(max(p.paid_weight or 0, 0) for p in prizes))
    limits = (
        (VIDEO_WEEK, _left(caps.week_videos, standing.videos_week), True),
        (BUDGET, _left(caps.week_budget, standing.budget_used), True),
        (BONUS_DAY, _left(caps.day_tries, standing.tries_today), False),
    )
    weights: list[int] = []
    fired: list[str] = []
    for prize in prizes:
        weight = max(prize.weight or 0, 0)
        over = [
            name
            for name, left, of_videos in limits
            if left is not None and _amount(prize, of_videos) > left
        ]
        if weight and over:
            weight = 0
            fired += [name for name in over if name not in fired]
        weights.append(weight)
    return Odds(tuple(weights), tuple(fired))

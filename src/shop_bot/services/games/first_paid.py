"""A player's first bought plays are kinder: «1 видео» and «+1 попытка» come out of them more
often. The first purchase is the hardest one to repeat, and a small win right after it is what
brings the second.

The first `first_paid_plays` bought plays of a player (all the games together) draw these two
prizes with their weight × `first_paid_boost_pct` / 100; the bigger prizes (5 or 10 videos, 3
tries) and the rest stay as they are. It changes chances only: nothing is promised, a boosted play
may still come out empty. 0 plays: off (the default, until the owner turns it on)."""

from collections.abc import Sequence

from shop_bot.db.models.games import GamePrize
from shop_bot.repos.uow import Uow

PLAYS, BOOST = "first_paid_plays", "first_paid_boost_pct"
PLAYS_MAX, BOOST_RANGE = 10, (100, 300)


def boosted(prize: GamePrize) -> bool:
    """«1 видео» or «+1 попытка»: the small wins the first plays give more often."""
    kind = (prize.videos_count, prize.tries_count, prize.discount_pct)
    return kind in ((1, 0, 0), (0, 1, 0))


def weights(prizes: Sequence[GamePrize], drawn: Sequence[int], pct: int) -> tuple[int, ...]:
    return tuple(
        w * pct // 100 if w > 0 and boosted(p) else w for p, w in zip(prizes, drawn, strict=True)
    )


async def now(uow: Uow) -> tuple[int, int]:
    """How many first plays (0: off) and the boost in percents."""
    return await uow.settings.get_int(PLAYS), await uow.settings.get_int(BOOST)


async def state(uow: Uow) -> dict[str, int | list[int]]:
    """For the editor: how many first plays (0: off) and how much more often, in percents, with
    the ranges the owner may set them in."""
    plays, boost = await now(uow)
    return {
        "plays": plays,
        "boost": boost,
        "plays_max": PLAYS_MAX,
        "boost_range": list(BOOST_RANGE),
    }


async def bought_weights(
    uow: Uow, user_id: int, prizes: Sequence[GamePrize], drawn: Sequence[int]
) -> tuple[int, ...]:
    """The weights of a bought play's draw for this player."""
    plays, boost = await now(uow)
    if plays <= 0 or await uow.games.bought_count(user_id) >= plays:
        return tuple(drawn)
    return weights(prizes, drawn, boost)

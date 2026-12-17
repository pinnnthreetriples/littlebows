"""«Сапёр» (the game of kind `mines`): nine hats, three of one prize win it, the bomb is «Пусто».

The prize is drawn before any hat opens, by the very draw of the wheel (play.py: the same pool,
weights, hidden limits and newbies' scenarios). What is decided here is only the order in which
the hats show it (`opening`, stored in `game_plays.result`): the player chooses a hat, what
comes out of it is the next of `reveal` whichever hat it is.

    reveal: the sectors (state's `sectors[].index`) in the order the hats open. A win is 3 to 5
            of them, the last is the third of the prize won; a bomb is 2 to 5, the last is the
            sector of «Пусто». No other prize comes up more than twice.
    bomb:   the play won nothing.

Only prizes this very play could have won come out along the way (a prize the archive cannot pay
out, or a hidden limit has taken away, is never teased). When there is none the bomb is in the
first hat. Plays made before this had `{"gems": n}` there: they have no `reveal` to show.

The owner opens the game to the players by its own switch, off until he turns it on; admins
always have it. It also waits for the game as a whole (new_game.py) and for its own «включена»
in «🍀 Зона удачи»."""

import random
from collections.abc import Mapping, Sequence
from typing import Any

from shop_bot.db.models.games import Game, GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games import new_game
from shop_bot.services.games.pool import Pool

KIND = "mines"
SWITCH = "sapper_enabled"
SWITCHES = (new_game.SWITCH, SWITCH)  # what `available` reads
SAME = 3  # this many of one prize win it
MOST = 5  # hats a play opens at the most


def available(game: Game, is_admin: bool, settings: Mapping[str, str]) -> bool:
    """Whether the person may see and play `game` (any of the games); `settings` has SWITCHES."""
    if game.kind != KIND:
        return game.enabled
    return is_admin or (game.enabled and all(settings[key] == "1" for key in SWITCHES))


async def playable(uow: Uow, game: Game, is_admin: bool) -> bool:
    """`available` for one play: the switches are read only for this game."""
    settings = await uow.settings.many(SWITCHES) if game.kind == KIND else {}
    return available(game, is_admin, settings)


def opening(won: int, bomb: bool, others: Sequence[int], rng: random.Random) -> dict[str, Any]:
    """The order of the hats for the sector `won` (the one of «Пусто» when it is a `bomb`).
    `others` are the sectors that may come out along the way, without `won`."""
    pairs = [sector for sector in others for _ in range(SAME - 1)]
    if bomb:
        count = rng.randint(min(1, len(pairs)), min(MOST - 1, len(pairs)))
        return {"reveal": [*rng.sample(pairs, count), won], "bomb": True}
    count = rng.randint(0, min(MOST - SAME, len(pairs)))
    before = [won] * (SAME - 1) + rng.sample(pairs, count)
    rng.shuffle(before)
    return {"reveal": [*before, won], "bomb": False}


def reveal(
    pool: Pool, prize: GamePrize, weights: Sequence[int], rng: random.Random
) -> dict[str, Any]:
    """`opening` of a play that has drawn `prize`; `weights` are the play's odds, one per drawable
    prize (policy.py)."""
    sectors = pool.sectors()
    won = next(i for i, group in enumerate(sectors) if prize in group)
    live = [p for p, weight in zip(pool.drawable, weights, strict=True) if weight > 0]
    others = [
        i
        for i, group in enumerate(sectors)
        if i != won and not group[0].empty and any(p in live for p in group)
    ]
    return opening(won, prize.empty, others, rng)

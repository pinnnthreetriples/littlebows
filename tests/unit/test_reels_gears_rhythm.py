"""How often the gears come over a long run of real spins (services/games/reels/spin.py):
economics.py counts on one spin of gears.EVERY at most using a round, whatever its try."""

import asyncio
import random
from collections.abc import Callable
from datetime import UTC, timedelta

import pytest

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games.reels import gears
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.services.games.reels.gears import ALL, EVERY, Catch
from shop_bot.services.games.reels.spin import spin
from tests.reels_setup import NOW, USER, player, prize, setup
from tests.video_stock import stock

SPINS = 120
SOURCES = ("free", "bonus", "bought")


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "buy_lock", asyncio.Lock())


async def _users_of_rounds(
    uow: Uow, uses: Callable[[str], bool], *prizes: ReelPrize
) -> list[str | None]:
    """SPINS spins in a row, each on a try of a random kind: the kind of those that used a round,
    None for the others. `uses`: whether a round that waits goes with a try of this kind. Checks on
    the way that a round comes only when `spins_left` had said the next spin may bring one."""
    rng = random.Random(7)  # noqa: S311 - repeatable
    await setup(uow, *prizes)
    # No chest is settled during this simulation. Each spin may reserve another three.
    await stock(uow, [f"https://mega.nz/round-{i}" for i in range(SPINS * 3)])
    used: list[str | None] = []
    day = 0
    for n in range(SPINS):
        source = rng.choice(SOURCES) if n else "free"
        day += source == "free"
        user = await player(uow)
        user.bonus_tries, user.game_tries = int(source == "bonus"), 9
        await uow.commit()
        waiting = await gears.open_round(uow, USER)
        catch = Catch(waiting, ALL) if waiting is not None and uses(source) else None
        left = await gears.spins_left(uow, USER)
        now = NOW + timedelta(days=day)
        won = await spin(uow, USER, f"spin-{n}", now, rng, tz=UTC, admin=True, catch=catch)
        made = await uow.reels.spins.of_play(won.play_id)
        assert made is not None and won.source == source and (left == 1 or not made.offers)
        used.append(source if made.round_of is not None else None)
    return used


async def test_a_player_who_uses_every_round_at_once_uses_one_in_four_spins(uow: Uow) -> None:
    """Every spin here may offer one, so this is the most there can be."""
    quiet = prize("empty", 0, 2, 2), prize("coupon", 20), prize("tries", 1), prize("stars", 5)
    used = await _users_of_rounds(uow, lambda _source: True, *quiet)
    assert [n for n, source in enumerate(used, 1) if source] == list(range(EVERY + 1, SPINS, EVERY))
    assert set(used) == {None, *SOURCES}


@pytest.mark.parametrize("keeps_for", ["bought", None])
async def test_no_way_to_use_the_rounds_gives_more_of_them(uow: Uow, keeps_for: str | None) -> None:
    """Kept for bought tries or used by whim, among prizes after which none is offered: at no moment
    has more than one spin of four used a round."""
    whim = random.Random(3)  # noqa: S311 - repeatable
    prizes = [prize(*one) for one in (("empty", 0, 3, 3), ("videos", 1), ("discount", 25))]
    used = await _users_of_rounds(
        uow,
        lambda source: source == keeps_for if keeps_for else whim.random() < 0.5,
        *prizes,
        prize("coupon", 20),
    )
    rounds = [sum(source is not None for source in used[:n]) for n in range(1, SPINS + 1)]
    assert all(count * EVERY <= n for n, count in enumerate(rounds, 1))
    assert rounds[-1] > SPINS // 10

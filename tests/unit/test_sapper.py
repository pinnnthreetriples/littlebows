"""«Сапёр»: the order of the hats, the draw behind it (the wheel's own), the one free try of the
day, the switches, and the plays stored before it."""

import asyncio
from collections import Counter
from datetime import UTC, timedelta
from itertools import permutations

import pytest

from shop_bot.db.models.games import GamePlay
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import play as play_module
from shop_bot.services.games.play import play, result_of
from shop_bot.services.games.pool import load_pool
from shop_bot.services.games.sapper import KIND, SWITCH, SWITCHES, opening
from shop_bot.services.games.spend import NoTries
from shop_bot.services.games.view import play_json
from tests.sapper_on import sapper_on
from tests.unit.test_games_play import NOW, USER, _rng, _tries
from tests.unit.test_games_play import _setup as _wheel_setup
from tests.unit.test_games_roll import seeded

OTHERS = [1, 2, 3, 4, 5]


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())


async def _setup(
    uow: Uow,
    kind: str = "wheel",
    prizes: tuple[tuple[int, int], ...] = ((2, 1),),
    tries: int = 0,
) -> tuple[int, int]:
    found = await _wheel_setup(uow, kind, prizes=prizes, tries=tries)
    await sapper_on(uow)
    await uow.commit()
    return found


async def _ids(uow: Uow) -> dict[str, int]:
    return {g.kind: g.id for g in await uow.games.games()}


def test_a_win_ends_with_the_third_of_its_prize() -> None:
    sizes = Counter()
    for seed in range(400):
        order = opening(7, bomb=False, others=OTHERS, rng=seeded(seed))
        reveal, seen = order["reveal"], Counter(order["reveal"])
        assert order["bomb"] is False
        assert (reveal[-1], seen.pop(7)) == (7, 3)
        assert all(times <= 2 for times in seen.values()) and set(seen) <= set(OTHERS)
        sizes[len(reveal)] += 1
    assert set(sizes) == {3, 4, 5}


def test_a_bomb_comes_second_to_fifth_with_no_three_before_it() -> None:
    sizes = Counter()
    for seed in range(400):
        order = opening(0, bomb=True, others=OTHERS, rng=seeded(seed))
        before = Counter(order["reveal"][:-1])
        assert order["bomb"] is True and order["reveal"][-1] == 0
        assert 0 not in before and all(times <= 2 for times in before.values())
        sizes[len(order["reveal"])] += 1
    assert set(sizes) == {2, 3, 4, 5}


@pytest.mark.parametrize(("others", "bombs", "wins"), [([], {1}, {3}), ([4], {2, 3}, {3, 4, 5})])
def test_a_short_list_of_prizes_makes_short_orders(
    others: list[int], bombs: set[int], wins: set[int]
) -> None:
    rngs = [seeded(n) for n in range(60)]
    assert {len(opening(0, True, others, r)["reveal"]) for r in rngs} == bombs
    assert {len(opening(0, False, others, r)["reveal"]) for r in rngs} == wins


async def test_the_prizes_come_out_exactly_as_on_the_wheel(uow: Uow) -> None:
    """The same randomness gives the same prize in both games, so the chances are the same."""
    await _setup(uow, prizes=((0, 50), (1, 30), (1, 5), (2, 15), (3, 0)), tries=400)
    ids, won = await _ids(uow), {}
    tier = await uow.games.main_tier()
    sectors = (await load_pool(uow, tier.id, USER)).sectors()
    for kind in ("wheel", KIND):
        results = [
            await play(uow, USER, ids[kind], f"{kind}-{n}", NOW, seeded(n), tz=UTC)
            for n in range(60)
        ]
        won[kind] = [r.prize_id for r in results]
        if kind == KIND:
            for r in results:
                last = sectors[r.params["reveal"][-1]]
                assert r.prize_id in [p.id for p in last]
                assert r.params["bomb"] is (r.videos == 0)
                assert 3 not in r.params["reveal"]  # «3 видео» has weight 0: it is never teased
    assert won[KIND] == won["wheel"] and len(set(won[KIND])) == 4


async def test_a_prize_the_limits_took_away_is_not_teased(uow: Uow) -> None:
    await _setup(uow, kind=KIND, prizes=((0, 50), (1, 25), (2, 25)), tries=0)
    await uow.settings.set("game_week_video_cap", "1")  # «2 видео» cannot come out
    await uow.commit()
    mines = (await _ids(uow))[KIND]
    for n in range(12):
        now = NOW + timedelta(days=8 * n)  # a new week and a new free try each time
        result = await play(uow, USER, mines, f"w{n}", now, seeded(n), tz=UTC)
        assert 2 not in result.params["reveal"]


@pytest.mark.parametrize("order", list(permutations(("wheel", KIND, "dice"), 2)))
async def test_no_order_of_games_gives_a_second_free_try(uow: Uow, order: tuple[str, str]) -> None:
    await _setup(uow)
    ids = await _ids(uow)
    first = await play(uow, USER, ids[order[0]], "one", NOW, _rng(), tz=UTC)
    assert first.free
    for kind in ids:
        with pytest.raises(NoTries):
            await play(uow, USER, ids[kind], f"again-{kind}", NOW, _rng(), tz=UTC)
    tomorrow = NOW + timedelta(days=1)
    assert (await play(uow, USER, ids[order[1]], "two", tomorrow, _rng(), tz=UTC)).free


async def test_the_free_try_is_one_a_day_while_the_game_is_closed(uow: Uow) -> None:
    """As it is shipped: «Сапёр» is off, the wheel alone gives its try once a day, every day."""
    wheel, _ = await _wheel_setup(uow, "wheel", prizes=((2, 1),))
    mines = (await _ids(uow))[KIND]
    assert not await uow.settings.get_bool(SWITCH)
    for day in range(2):  # the third day of a streak gives a bonus try (streak.py)
        now = NOW + timedelta(days=day)
        with pytest.raises(Notice, match="недоступна"):
            await play(uow, USER, mines, f"mines-{day}", now, _rng(), tz=UTC)
        assert (await play(uow, USER, wheel, f"wheel-{day}", now, _rng(), tz=UTC)).free
        with pytest.raises(NoTries):
            await play(uow, USER, wheel, f"more-{day}", now, _rng(), tz=UTC)


async def test_a_repeated_request_returns_the_same_order(uow: Uow) -> None:
    mines, _ = await _setup(uow, kind=KIND, prizes=((1, 1), (0, 1)), tries=1)
    first = await play(uow, USER, mines, "same", NOW, seeded(1), tz=UTC)
    again = await play(uow, USER, mines, "same", NOW, seeded(2), tz=UTC)
    assert again.replayed and again == first and again.params == first.params
    assert await _tries(uow) == 1


async def test_the_switches_hold_for_a_player_and_not_for_an_admin(uow: Uow) -> None:
    mines, _ = await _setup(uow, kind=KIND, tries=9)
    for n, key in enumerate(SWITCHES):
        await uow.settings.set(key, "0")
        await uow.commit()
        with pytest.raises(Notice, match="недоступна"):
            await play(uow, USER, mines, f"off-{n}", NOW, _rng(), tz=UTC)
        await play(uow, USER, mines, f"adm-{n}", NOW, _rng(), tz=UTC, admin=True)
        await uow.settings.set(key, "1")
    await uow.commit()
    assert (await play(uow, USER, mines, "on", NOW, _rng(), tz=UTC)).videos == 2


async def test_a_play_made_before_is_replayed_though_the_game_is_closed(uow: Uow) -> None:
    mines, _ = await _setup(uow, kind=KIND)
    first = await play(uow, USER, mines, "lost", NOW, _rng(), tz=UTC)
    await uow.settings.set(SWITCHES[-1], "0")
    await uow.commit()
    again = await play(uow, USER, mines, "lost", NOW, _rng(), tz=UTC)
    assert again.replayed and again.play_id == first.play_id


async def test_a_play_stored_with_gems_is_still_read(uow: Uow) -> None:
    mines, tier_id = await _setup(uow, kind=KIND)
    [prize] = await uow.games.prizes(tier_id)
    old = GamePlay(
        user_id=USER,
        game_id=mines,
        tier_id=tier_id,
        prize_id=prize.id,
        videos_count=2,
        request_id="old",
        result={"gems": 3},
        free=True,
        day="2026-11-01",
    )
    uow.add(old)
    await uow.commit()
    body = await play_json(uow, await result_of(uow, old), NOW, new_game=True)
    assert (body["params"], body["videos"], body["sector"]) == ({"gems": 3}, 2, 0)
    again = await play(uow, USER, mines, "old", NOW, _rng(), tz=UTC)
    assert again.replayed and again.params == {"gems": 3}

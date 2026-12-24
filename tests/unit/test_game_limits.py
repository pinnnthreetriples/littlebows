"""The hidden limits of the free game in real plays: free and won tries stop giving videos and
tries past the caps, bought tries do not, and the players see nothing different."""

import asyncio
import json
from datetime import UTC, timedelta

import pytest

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games import play as play_module
from shop_bot.services.games.limits import KEYS
from shop_bot.services.games.play import PlayResult, play
from shop_bot.services.games.pool import load_pool
from shop_bot.services.games.spend import NoTries
from shop_bot.services.games.view import play_json, state
from tests.limits_off import scenarios_off
from tests.unit.test_games_play import NOW, USER, _rng, _setup

OTHER = 92


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())


async def _caps(uow: Uow, videos: int = 1, tries: int = 3, budget: int = 20) -> None:
    for key, value in zip(KEYS.values(), (videos, tries, budget), strict=True):
        await uow.settings.set(key, str(value))
    await uow.commit()


async def _give(uow: Uow, user_id: int, count: int, *, bonus: bool = True) -> None:
    await uow.users.add_tries(user_id, count, bonus=bonus, kind="admin")
    await uow.commit()


async def _row(uow: Uow, result: PlayResult):
    row = await uow.games.play_by_id(result.play_id)
    assert row is not None
    return row


async def _segment_is_the_prize(uow: Uow, tier_id: int, result: PlayResult) -> None:
    drawable = (await load_pool(uow, tier_id, USER)).drawable
    assert drawable[result.params["segment"]].id == result.prize_id


async def test_one_free_video_then_nothing_but_a_bought_try_still_wins(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow, prizes=((1, 100), (0, 1)), limits=True)
    await _caps(uow)  # a cap of 1 video a week
    first = await play(uow, USER, game_id, "free", NOW, _rng(), tz=UTC)
    assert first.videos == 1
    await _give(uow, USER, 500)
    for n in range(500):
        result = await play(uow, USER, game_id, f"b{n}", NOW, _rng(), tz=UTC)
        assert result.videos == 0
        assert (await _row(uow, result)).capped == "video_week"
        await _segment_is_the_prize(uow, tier_id, result)
    await _give(uow, USER, 1, bonus=False)
    bought = await play(uow, USER, game_id, "paid", NOW, _rng(), tz=UTC)
    row = await _row(uow, bought)
    assert (bought.videos, row.source, row.capped) == (1, "bought", "")
    await _give(uow, USER, 1)
    later = await play(
        uow, USER, game_id, "later", NOW + timedelta(days=7, minutes=1), _rng(), tz=UTC
    )
    assert later.videos == 1  # the free video of a week ago is out of the last 7 days


async def test_the_daily_cap_stops_won_tries_until_the_next_day(uow: Uow) -> None:
    # 5 videos never come out of a free or won try (over the cap of 1 a week)
    game_id, tier_id = await _setup(uow, prizes=((0, 1), (5, 1)), limits=True)
    await uow.games.add_prize(tier_id, 0, 1000, tries_count=1)
    await scenarios_off(uow)  # a newbie's scenario would give a try of its own
    await uow.commit()
    won = []
    while True:  # the won tries pay for the next plays: the chain ends at the cap
        try:
            won.append((await play(uow, USER, game_id, f"r{len(won)}", NOW, _rng(), tz=UTC)).tries)
        except NoTries:
            break
    assert won == [1, 1, 1, 0]
    tomorrow = NOW + timedelta(days=1)
    assert (await play(uow, USER, game_id, "next", tomorrow, _rng(), tz=UTC)).tries == 1


async def test_the_budget_stops_free_videos_for_everyone_but_not_bought_ones(uow: Uow) -> None:
    game_id, _ = await _setup(uow, prizes=((1, 100), (0, 1)), limits=True)
    await _caps(uow, videos=0, budget=2)
    uow.add(User(id=OTHER))
    await uow.commit()
    await _give(uow, USER, 1)
    assert (await play(uow, USER, game_id, "a1", NOW, _rng(), tz=UTC)).videos == 1
    assert (await play(uow, USER, game_id, "a2", NOW, _rng(), tz=UTC)).videos == 1
    other = await play(uow, OTHER, game_id, "o1", NOW, _rng(), tz=UTC)
    assert other.videos == 0
    assert (await _row(uow, other)).capped == "budget"
    await _give(uow, OTHER, 1, bonus=False)
    assert (await play(uow, OTHER, game_id, "o2", NOW, _rng(), tz=UTC)).videos == 1
    stats = await uow.game_limits.videos_by_source(NOW - timedelta(days=7))
    assert stats == {"free": 1, "bonus": 1, "bought": 1}


async def test_a_capped_player_sees_the_same_prizes_and_chances(uow: Uow) -> None:
    game_id, _ = await _setup(uow, prizes=((1, 100), (0, 1), (2, 5)), limits=True)
    uow.add(User(id=OTHER))
    await uow.commit()
    before = (await state(uow, USER, NOW))["games"]
    await play(uow, USER, game_id, "win", NOW, _rng(), tz=UTC)
    capped, fresh = (await state(uow, USER, NOW))["games"], (await state(uow, OTHER, NOW))["games"]
    for games in (capped, fresh):
        for old, new in zip(before, games, strict=True):
            assert new["tiers"] == old["tiers"]
    assert "capped" not in json.dumps(capped)


async def test_a_replay_of_a_capped_play_is_the_same_play(uow: Uow) -> None:
    game_id, _ = await _setup(uow, prizes=((1, 100), (0, 1)), limits=True)
    await play(uow, USER, game_id, "win", NOW, _rng(), tz=UTC)
    await _give(uow, USER, 1)
    first = await play(uow, USER, game_id, "same", NOW, _rng(), tz=UTC)
    again = await play(uow, USER, game_id, "same", NOW, _rng(), tz=UTC)
    assert again.replayed and again == first
    user = await uow.users.get(USER)
    assert user is not None and user.tries_balance == 0


async def test_the_player_never_sees_which_limit_fired(uow: Uow) -> None:
    game_id, _ = await _setup(uow, prizes=((1, 100), (0, 1)), limits=True)
    await _caps(uow)  # a cap of 1 video a week
    await play(uow, USER, game_id, "win", NOW, _rng(), tz=UTC)
    await _give(uow, USER, 1)
    result = await play(uow, USER, game_id, "capped", NOW, _rng(), tz=UTC)
    assert (await _row(uow, result)).capped == "video_week"
    body = await play_json(uow, result)
    assert "capped" not in body and "video_week" not in json.dumps(body)

"""The weekly budget of the free game opens day by day in shop time: a real play on Monday just
after midnight in Moscow sees Monday's share, what a day did not use carries over, and on Sunday
the whole budget is open."""

import asyncio
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from shop_bot.repos.uow import Uow
from shop_bot.services.games import play as play_module
from shop_bot.services.games.play import play
from tests.unit.test_game_limits import _caps, _give, _row
from tests.unit.test_games_play import USER, _rng, _setup

MOSCOW = ZoneInfo("Europe/Moscow")
SUNDAY = datetime(2026, 11, 8, 23, 30)  # shop time; 20:30 UTC
MONDAY = datetime(2026, 11, 9, 0, 30)  # shop time; still Sunday 21:30 in UTC


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())


async def _videos(uow: Uow, game_id: int, request_id: str, now: datetime) -> int:
    return (await play(uow, USER, game_id, request_id, now, _rng(), tz=MOSCOW)).videos


async def test_monday_in_shop_time_opens_a_seventh_of_the_budget(uow: Uow) -> None:
    game_id, _ = await _setup(uow, prizes=((1, 100), (0, 1)), limits=True)
    await _caps(uow, videos=0, tries=0, budget=7)
    await _give(uow, USER, 10)
    assert await _videos(uow, game_id, "sun", SUNDAY) == 1  # last week's Sunday: all 7 open
    assert await _videos(uow, game_id, "mon1", MONDAY) == 1  # a new week: Monday's 1 of 7
    result = await play(uow, USER, game_id, "mon2", MONDAY, _rng(), tz=MOSCOW)
    assert result.videos == 0
    assert (await _row(uow, result)).capped == "budget"


async def test_what_monday_did_not_use_is_open_later_and_sunday_has_it_all(uow: Uow) -> None:
    game_id, _ = await _setup(uow, prizes=((1, 100), (0, 1)), limits=True)
    await _caps(uow, videos=0, tries=0, budget=7)
    await _give(uow, USER, 20)
    thursday = datetime(2026, 11, 12, 12, 0)  # nobody played Monday … Wednesday: 4 open
    won = [await _videos(uow, game_id, f"thu{n}", thursday) for n in range(6)]
    assert won == [1, 1, 1, 1, 0, 0]
    sunday = datetime(2026, 11, 15, 22, 0)
    won = [await _videos(uow, game_id, f"sun{n}", sunday) for n in range(5)]
    assert won == [1, 1, 1, 0, 0]  # 4 + 3 = the whole 7


async def test_without_a_budget_nothing_is_paced(uow: Uow) -> None:
    game_id, _ = await _setup(uow, prizes=((1, 100), (0, 1)), limits=True)
    await _caps(uow, videos=0, tries=0, budget=0)
    await _give(uow, USER, 5)
    won = [await _videos(uow, game_id, f"m{n}", MONDAY) for n in range(5)]
    assert won == [1] * 5

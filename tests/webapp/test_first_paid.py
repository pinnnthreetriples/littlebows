"""A player's first bought plays draw «1 видео» and «+1 попытка» more often
(services/games/first_paid.py); the owner sets how many and how much in the editor."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePrize
from shop_bot.db.models.shop import User
from shop_bot.services.games import first_paid
from tests.webapp.conftest import PLAYER, open_game
from tests.webapp.deck_helpers import play
from tests.webapp.test_admin import _error, _send

pytestmark = pytest.mark.usefixtures("new_game_on")
PAYOUT = "/api/admin/payout"


def test_only_the_small_wins_are_boosted() -> None:
    prizes = [
        GamePrize(videos_count=v, tries_count=t, discount_pct=d)
        for v, t, d in (
            (0, 0, 0),
            (1, 0, 0),
            (0, 1, 0),
            (5, 0, 0),
            (0, 3, 0),
            (0, 0, 25),
            (1, 0, 0),
        )
    ]
    assert first_paid.weights(prizes, [550, 30, 250, 2, 20, 110, 0], 180) == (
        550,
        54,
        450,
        2,
        20,
        110,
        0,  # a prize that never comes out stays out
    )


async def test_the_first_bought_plays_and_no_more(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 10), (0, 90)), links=10)
    async with sessionmaker() as session:
        user = await session.get(User, PLAYER)
        assert user is not None
        user.game_stars = 500
        await session.commit()
    assert (await play(web, game_id, tier_id, "free-play-0001")).status == 200
    pool = (await _send(web, "PUT", PAYOUT, {"first_plays": 2, "first_boost": 200}))["pool"]
    first = pool["payout"]["first"]
    assert first == {"plays": 2, "boost": 200, "plays_max": 10, "boost_range": [100, 300]}
    seen: list[tuple[int, ...]] = []
    real = first_paid.weights
    monkeypatch.setattr(
        first_paid, "weights", lambda p, d, pct: seen.append(real(p, d, pct)) or real(p, d, pct)
    )
    for n in range(3):
        resp = await play(web, game_id, tier_id, f"paid-play-000{n}", pay="stars")
        assert resp.status == 200
    assert seen == [(20, 90), (20, 90)]  # the third bought play draws as set


async def test_the_owner_sets_it_within_its_ranges(web: TestClient) -> None:
    assert "Первых купленных" in await _error(
        web, "PUT", PAYOUT, {"first_plays": 11, "first_boost": 180}
    )
    assert "Насколько чаще" in await _error(
        web, "PUT", PAYOUT, {"first_plays": 3, "first_boost": 50}
    )
    await _error(web, "PUT", PAYOUT, {"first_plays": 3})
    await _error(web, "PUT", PAYOUT, {"first_plays": 3, "first_boost": 180, "rtp": 50})

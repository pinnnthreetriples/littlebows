"""The progressive jackpot (services/games/jackpot.py): a play paid with game stars puts its fee
into the pool and may win all of it; free plays neither pay nor win; the owner turns it on and
sets its numbers in the editor."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.jackpot import JackpotHit
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import play
from tests.webapp.test_admin import _error, _send

pytestmark = pytest.mark.usefixtures("new_game_on")
SETTINGS = "/api/admin/settings"
PRICE = 25  # game_try_price_stars


async def _ready(maker: async_sessionmaker, web: TestClient, stars: int = 200) -> tuple[int, int]:
    """A wheel, a player with `stars` to play with, his free try of the day spent."""
    game_id, tier_id = await open_game(maker, prizes=((1, 1), (0, 9)), links=10)
    async with maker() as session:
        user = await session.get(User, PLAYER)
        assert user is not None
        user.game_stars = stars
        await session.commit()
    first = await play(web, game_id, tier_id, "free-play-0001")
    assert first.status == 200, await first.text()
    return game_id, tier_id


async def _numbers(maker: async_sessionmaker) -> tuple[int, int, int]:
    async with maker() as session:
        return await Uow(session).jackpot.numbers()


async def _set(maker: async_sessionmaker, key: str, value: str) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(key, value)
        await uow.commit()


async def _state(web: TestClient) -> dict:
    return await (await web.get("/api/state", headers=auth(PLAYER))).json()


async def test_it_is_off_until_the_owner_turns_it_on(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await _ready(sessionmaker, web)
    assert (await _state(web))["jackpot"] is None
    body = await (await play(web, game_id, tier_id, "paid-play-0001", pay="stars")).json()
    assert "jackpot" not in body and "jackpot_pool" not in body
    assert await _numbers(sessionmaker) == (0, 0, 0)


async def test_turning_it_on_seeds_the_pool_once(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _ready(sessionmaker, web)
    saved = await _send(web, "PATCH", SETTINGS, {"jackpot_enabled": True})
    assert (saved["jackpot"]["enabled"], saved["jackpot"]["pool"]) == (True, 1000)
    assert saved["jackpot"]["seeded"] == 1000
    await _send(web, "PATCH", SETTINGS, {"jackpot_enabled": False})
    again = await _send(web, "PATCH", SETTINGS, {"jackpot_enabled": True})
    assert (again["jackpot"]["pool"], again["jackpot"]["seeded"]) == (1000, 1000)
    assert (await _state(web))["jackpot"] == {"pool": 1000, "min": 1000}


async def test_a_paid_play_pays_the_fee_and_a_free_one_does_not(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await _ready(sessionmaker, web)
    await _send(web, "PATCH", SETTINGS, {"jackpot_enabled": True})
    await _set(sessionmaker, "jackpot_odds", "1000000")
    for n in range(5):
        body = await (await play(web, game_id, tier_id, f"paid-play-000{n}", pay="stars")).json()
        assert body["jackpot"] == 0
    # 5 fees of 1 star (5% of 25): 20% of each is less than a star, so all five are in the pool
    assert await _numbers(sessionmaker) == (1005, 0, 1000)
    assert body["jackpot_pool"] == {"pool": 1005, "min": 1000}


async def test_a_win_takes_the_whole_pool_and_it_starts_from_the_reserve(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await _ready(sessionmaker, web)
    await _send(web, "PATCH", SETTINGS, {"jackpot_enabled": True})
    await _set(sessionmaker, "jackpot_odds", "1")  # every paid play wins
    body = await (await play(web, game_id, tier_id, "paid-play-0001", pay="stars")).json()
    assert body["jackpot"] == 1001  # the seed and its own fee
    assert body["stars_balance"] == 200 - PRICE + 1001
    assert body["jackpot_pool"] == {"pool": 0, "min": 1000}  # the reserve was empty
    again = await (await play(web, game_id, tier_id, "paid-play-0001", pay="stars")).json()
    assert again["jackpot"] == 1001  # the same request: the same play, nothing paid twice
    async with sessionmaker() as session:
        user = await session.get(User, PLAYER)
        assert user is not None
        assert (user.game_stars, user.game_stars_out) == (1176, 1001)
        assert user.withdraw_started_at is not None  # the stars can be taken out in time
        hit = (await session.scalars(select(JackpotHit))).one()
        move = (await session.scalars(select(StarMove).where(StarMove.kind == "jackpot"))).one()
        assert (hit.amount, hit.user_id, move.amount, move.ref) == (1001, PLAYER, 1001, hit.play_id)
        assert await Uow(session).wallet.won_total(PLAYER) == 1001  # it counts as won stars
    # a pool under the threshold is not won, however lucky the play
    body = await (await play(web, game_id, tier_id, "paid-play-0002", pay="stars")).json()
    assert (body["jackpot"], body["jackpot_pool"]["pool"]) == (0, 1)


async def test_the_owner_sets_its_numbers_within_their_ranges(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    saved = await _send(web, "PATCH", SETTINGS, {"jackpot_odds": 2000, "jackpot_cap": 5000})
    assert (saved["jackpot"]["odds"], saved["jackpot"]["cap"]) == (2000, 5000)
    assert saved["jackpot"]["ranges"]["fee_pct"] == [1, 20]
    assert "Доля джекпота" in await _error(web, "PATCH", SETTINGS, {"jackpot_fee_pct": 21})
    assert "Шанс джекпота" in await _error(web, "PATCH", SETTINGS, {"jackpot_odds": 1})
    assert "потолок" in await _error(web, "PATCH", SETTINGS, {"jackpot_cap": 500})
    await _error(web, "PATCH", SETTINGS, {"jackpot_enabled": "yes"})

"""The new game's state knows the player's name, and a won prize carries its price in Stars."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.games.prize import prize_value_stars
from shop_bot.services.identity import DISCORD_MIN
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import play

pytestmark = pytest.mark.usefixtures("new_game_on")


async def _price(maker: async_sessionmaker, stars: str) -> None:
    async with maker() as session:
        await Uow(session).settings.set("video_price_stars", stars)
        await session.commit()


async def test_the_state_has_the_players_first_name(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    body = await (await web.get("/api/state", headers=auth())).json()
    assert body["name"] == "Анна"


async def test_a_won_video_costs_its_stars_in_the_play_and_its_replay(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),))
    await _price(sessionmaker, "80")
    body = await (await play(web, game_id, tier_id)).json()
    assert (body["price_cents"], body["price_stars"]) == (200, 160)
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last["price_stars"] == 160


async def test_no_stars_price_is_zero_so_the_page_shows_dollars(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),))
    await _price(sessionmaker, "0")
    body = await (await play(web, game_id, tier_id)).json()
    assert (body["price_cents"], body["price_stars"]) == (200, 0)


async def test_stars_are_no_price_in_discord(sessionmaker: async_sessionmaker) -> None:
    await _price(sessionmaker, "80")
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await prize_value_stars(uow, PLAYER, 3) == 240
        assert await prize_value_stars(uow, DISCORD_MIN + 1, 3) == 0
        assert await prize_value_stars(uow, PLAYER, 0) == 0

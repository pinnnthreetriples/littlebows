"""The new game's state knows the player's name and whether error reports are taken; a won prize carries its price in Stars."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.games.prize import prize_value_stars
from shop_bot.webapp.keys import CONFIG
from tests.stored_setting import stored
from tests.webapp.conftest import auth, open_game
from tests.webapp.deck_helpers import play

pytestmark = pytest.mark.usefixtures("new_game_on")


async def _price(maker: async_sessionmaker, stars: str) -> None:
    async with maker() as session:
        await stored(Uow(session), "video_price_stars", stars)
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


async def test_the_prize_is_counted_in_stars(sessionmaker: async_sessionmaker) -> None:
    await _price(sessionmaker, "80")
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await prize_value_stars(uow, 3) == 240
        assert await prize_value_stars(uow, 0) == 0


async def test_the_state_says_whether_the_games_error_reports_are_taken(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The page starts Sentry once its home rests only when the server sends its reports on (webapp/tunnel.py)."""
    await open_game(sessionmaker)
    off = await (await web.get("/api/state", headers=auth())).json()
    monkeypatch.setattr(web.server.app[CONFIG], "sentry_game_dsn", "https://key@sentry.test/1")
    on = await (await web.get("/api/state", headers=auth())).json()
    assert (off["reports"], on["reports"]) == (False, True)

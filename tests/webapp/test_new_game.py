"""The owner's switch for the new game: off, a player gets 404 from its endpoints
(the bot says «Идут технические работы»); an admin passes; on, everyone passes."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games.new_game import SWITCH
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.deck_helpers import play

NEW = (
    ("POST", "/api/play/choose", {"play_id": 1, "sell": []}),
    ("POST", "/api/room/spin", {"request_id": "spin-req-0001"}),
    ("POST", "/api/wallet/topup", {"stars": 50}),
    ("GET", "/api/wallet/history", None),
)


async def _call(web: TestClient, method: str, path: str, body: dict | None, user_id: int):
    return await web.request(method, path, headers=auth(user_id), json=body)


@pytest.mark.parametrize(("method", "path", "body"), NEW)
async def test_off_a_player_gets_404(
    web: TestClient, sessionmaker: async_sessionmaker, method: str, path: str, body: dict | None
) -> None:
    await open_game(sessionmaker)
    assert (await _call(web, method, path, body, PLAYER)).status == 404


@pytest.mark.parametrize("extra", [{}, {"deck": False}, {"deck": True}, {"pay": "stars"}])
async def test_off_every_play_is_refused_and_costs_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, extra: dict
) -> None:
    game_id, tier_id = await open_game(sessionmaker, tries=1)
    assert (await play(web, game_id, tier_id, **extra)).status == 404
    async with sessionmaker() as session:
        uow = Uow(session)
        user = await uow.users.get(PLAYER)
        assert user is not None and user.game_tries == 1
        assert await uow.games.play_by_request("deck-req-0001") is None


async def test_off_an_admin_passes(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    await open_game(sessionmaker)
    response = await _call(web, "GET", "/api/wallet/history", None, ADMIN)
    assert response.status == 200


async def test_on_a_player_passes(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    await open_game(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(SWITCH, "1")
        await uow.commit()
    response = await _call(web, "GET", "/api/wallet/history", None, PLAYER)
    assert response.status == 200


NEW_STATE = {"name", "keys", "stars", "won_total", "room", "spin_price", "topup", "wins_feed"}
NEW_PLAY = {"sector", "stars_balance", "price_stars"}


async def _seen(web: TestClient, maker: async_sessionmaker, user_id: int) -> tuple[dict, dict]:
    """The state, and a play answered as it is made and as /api/plays/last repeats it."""
    game_id, tier_id = await open_game(maker, tries=1)
    state = await (await web.get("/api/state", headers=auth(user_id))).json()
    played = await (await play(web, game_id, tier_id, user_id=user_id)).json()
    last = await (await web.get("/api/plays/last", headers=auth(user_id))).json()
    assert set(played) == set(last)
    return state, played


def _tiers(state: dict) -> list[dict]:
    return [tier for game in state["games"] for tier in game["tiers"]]


async def test_off_a_player_gets_the_old_state_and_last_play(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(settings.DEFAULTS, SWITCH, "1")
    await _seen(web, sessionmaker, PLAYER)  # a play made before the owner turned the game off
    monkeypatch.setitem(settings.DEFAULTS, SWITCH, "0")
    state = await (await web.get("/api/state", headers=auth())).json()
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert not NEW_STATE & set(state) and not NEW_PLAY & set(last)
    assert all(set(tier) == {"id", "level", "title", "prizes"} for tier in _tiers(state))


async def test_off_an_admin_gets_the_new_fields(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    state, played = await _seen(web, sessionmaker, ADMIN)
    assert NEW_STATE <= set(state) and NEW_PLAY <= set(played)
    assert all("sectors" in tier for tier in _tiers(state))


@pytest.mark.usefixtures("new_game_on")
async def test_on_a_player_gets_the_new_fields(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    state, played = await _seen(web, sessionmaker, PLAYER)
    assert NEW_STATE <= set(state) and NEW_PLAY <= set(played)
    assert all("sectors" in tier for tier in _tiers(state))

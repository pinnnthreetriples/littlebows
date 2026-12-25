"""A game that is gone, whose row an old database keeps for its plays: nobody sees it in the Mini App
or in its editor, and nobody plays it."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.repos.uow import Uow
from tests.gone_game import TITLE, gone_game
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game

pytestmark = pytest.mark.usefixtures("new_game_on")


async def _kept(maker: async_sessionmaker) -> int:
    """The game's id, the player's bought tries and one old play of it, «old-dice-01»."""
    await open_game(maker, tries=3)
    async with maker() as session:
        uow = Uow(session)
        game_id = await gone_game(uow)
        uow.add(
            GamePlay(
                user_id=PLAYER,
                game_id=game_id,
                free=False,
                source="bought",
                request_id="old-dice-01",
                result={"dice": [2, 3]},
            )
        )
        await uow.commit()
    return game_id


async def _play(web: TestClient, game_id: int, request_id: str, user: int = PLAYER):
    body = {"game_id": game_id, "tier_id": None, "request_id": request_id}
    return await web.post("/api/play", headers=auth(user), json=body)


async def _left(maker: async_sessionmaker) -> tuple[int, int]:
    """(plays in all, the player's tries)."""
    async with maker() as session:
        user = await Uow(session).users.get(PLAYER)
        assert user is not None
        plays = await session.scalar(select(func.count()).select_from(GamePlay))
        return int(plays or 0), user.tries_balance


async def test_a_play_of_a_gone_game_is_refused_and_costs_nothing(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The row kept, and an id that has no row at all: the same usual refusal, for an admin too."""
    game_id = await _kept(sessionmaker)
    before = await _left(sessionmaker)
    for n, (asked, user) in enumerate(((game_id, PLAYER), (game_id + 1, PLAYER), (game_id, ADMIN))):
        resp = await _play(web, asked, f"new-dice-0{n}", user)
        assert resp.status == 400 and "Игра сейчас недоступна" in (await resp.json())["message"]
    assert await _left(sessionmaker) == before == (1, 3)


async def test_the_retry_of_an_old_play_still_answers_with_it(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id = await _kept(sessionmaker)
    resp = await _play(web, game_id, "old-dice-01")
    assert resp.status == 200 and (await resp.json())["params"] == {"dice": [2, 3]}
    assert await _left(sessionmaker) == (1, 3)


async def test_neither_the_state_nor_the_editor_lists_it(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id = await _kept(sessionmaker)
    state = await (await web.get("/api/state", headers=auth())).json()
    assert [g["kind"] for g in state["games"]] == ["wheel"]
    editor = await (await web.get("/api/admin/editor", headers=auth(ADMIN))).json()
    assert [g["kind"] for g in editor["games"]] == ["wheel", "mines"]
    resp = await web.patch(
        f"/api/admin/games/{game_id}", headers=auth(ADMIN), json={"title": "Кубики"}
    )
    assert resp.status == 400 and "Игра не найдена" in (await resp.json())["message"]
    async with sessionmaker() as session:
        game = await Uow(session).games.game(game_id)
        assert game is not None and game.title == TITLE

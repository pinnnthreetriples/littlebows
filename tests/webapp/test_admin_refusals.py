"""A change of the games is kept only when its unit of work commits: the editor checks a refusal
before writing anything and never commits by itself, so a rollback or an error later in the same
request (the bot's handler, the Mini App's answer) leaves the database as it was."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor
from shop_bot.webapp import admin_api
from tests.webapp.conftest import ADMIN, auth


async def _wheel_prizes(maker: async_sessionmaker) -> list[tuple[int, int, int, int]]:
    """(id, videos, tries, weight) of the wheel's prizes, as the database has them."""
    async with maker() as session:
        games = Uow(session).games
        game = await games.game_by_kind("wheel")
        assert game is not None
        prizes = await games.prizes((await games.main_tier(game.id)).id)
        return [(p.id, p.videos_count, p.tries_count, p.weight) for p in prizes]


async def test_an_edit_is_undone_with_its_unit_of_work(sessionmaker: async_sessionmaker) -> None:
    before = await _wheel_prizes(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        prize_id, videos, _, weight = next(p for p in before if p[1] > 0)
        game, prize = await editor.prize_of(uow, prize_id)
        await editor.edit_prize(uow, game, prize, weight=weight + 1)
        await editor.edit_prize(uow, game, prize, videos=videos + 1)
        await uow.rollback()
    assert await _wheel_prizes(sessionmaker) == before


async def test_a_refusal_writes_nothing_even_when_committed(
    sessionmaker: async_sessionmaker,
) -> None:
    before = await _wheel_prizes(sessionmaker)
    empty = next(p for p in before if p[1] == 0 and p[2] == 0)
    async with sessionmaker() as session:
        uow = Uow(session)
        game, prize = await editor.prize_of(uow, empty[0])
        with pytest.raises(Notice, match="пустой приз"):
            await editor.edit_prize(uow, game, prize, videos=3)
        with pytest.raises(Notice, match="пустой приз"):
            await editor.delete_prize(uow, game, prize)
        await uow.commit()  # what the bot's middleware does after a handler answered a Notice
    assert await _wheel_prizes(sessionmaker) == before


@pytest.mark.parametrize("method", ["PATCH", "DELETE"])
async def test_an_error_after_the_edit_keeps_the_database(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    monkeypatch: pytest.MonkeyPatch,
    method: str,
) -> None:
    before = await _wheel_prizes(sessionmaker)
    prize_id = next(p[0] for p in before if p[1] > 0)

    async def broken(*_args: object) -> dict:
        raise Notice("Ответ не собрался.")

    monkeypatch.setattr(admin_api, "game_json", broken)
    body = {"weight": 7} if method == "PATCH" else None
    answer = await web.request(
        method, f"/api/admin/prizes/{prize_id}", json=body, headers=auth(ADMIN)
    )
    assert answer.status == 400 and (await answer.json())["message"] == "Ответ не собрался."
    assert await _wheel_prizes(sessionmaker) == before

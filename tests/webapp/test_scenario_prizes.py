"""The prizes of tries the newbies' scenarios play stay in the games while a scenario is on: in
the Mini App's editor and in the bot's (the same rules, services/games/editor.py)."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor
from shop_bot.services.games.scenarios import set_enabled
from tests.webapp.conftest import ADMIN, auth


async def _wheel(web: TestClient) -> dict:
    resp = await web.get("/api/admin/editor", headers=auth(ADMIN))
    return next(g for g in (await resp.json())["games"] if g["kind"] == "wheel")


async def _switch(maker: async_sessionmaker, **enabled: bool) -> None:
    """Scenarios by letter: a=True turns «Сценарий А» on; the rest go off."""
    titles = {"a": "Сценарий А", "b": "Сценарий Б", "c": "Сценарий В"}
    on = {titles[k] for k, v in enabled.items() if v}
    async with maker() as session:
        uow = Uow(session)
        for scenario in await uow.scenarios.scenarios():
            await set_enabled(uow, scenario.id, scenario.title in on)
        await uow.commit()


async def test_the_mini_app_refuses_to_delete_a_scenarios_try_prize(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    tries = {p["tries"]: p["id"] for p in (await _wheel(web))["prizes"] if p["tries"]}
    assert set(tries) == {1, 3}
    resp = await web.delete(f"/api/admin/prizes/{tries[3]}", headers=auth(ADMIN))
    body = await resp.json()
    assert resp.status == 400 and "нужен сценариям новичков" in body["message"]
    resp = await web.patch(f"/api/admin/prizes/{tries[1]}", json={"videos": 2}, headers=auth(ADMIN))
    assert resp.status == 400  # turning it into videos takes it away just the same
    resp = await web.patch(f"/api/admin/prizes/{tries[1]}", json={"weight": 5}, headers=auth(ADMIN))
    assert resp.status == 200  # its weight is the owner's
    await _switch(sessionmaker, b=True)  # Б plays +3 only: +1 may go
    resp = await web.delete(f"/api/admin/prizes/{tries[1]}", headers=auth(ADMIN))
    assert resp.status == 200
    await _switch(sessionmaker)
    resp = await web.delete(f"/api/admin/prizes/{tries[3]}", headers=auth(ADMIN))
    assert resp.status == 200


async def test_the_bot_editor_keeps_one_prize_of_each_kind(
    sessionmaker: async_sessionmaker,
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        game = await uow.games.game_by_kind("mines")
        assert game is not None
        one = next(
            p
            for p in await uow.games.prizes((await uow.games.main_tier(game.id)).id)
            if p.tries_count == 1
        )
        second = await editor.add_prize(uow, game, 0, 1, tries=1)
        await editor.delete_prize(uow, game, one)  # another +1 is left
        with pytest.raises(Notice, match="🎟 Попытка"):
            await editor.delete_prize(uow, game, second)

"""The Mini App and the retention of the free game: the editor's reminder hour and streak switch,
and the streak's field of a play."""

import json

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.test_admin import _error, _send


async def test_the_reminder_hour_and_the_streak_are_shown_and_saved(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    editor = await _send(web, "GET", "/api/admin/editor")
    assert (editor["reminder_hour"], editor["streak_enabled"]) == (11, True)
    saved = await _send(
        web, "PATCH", "/api/admin/settings", {"reminder_hour": 0, "streak_enabled": False}
    )
    assert (saved["reminder_hour"], saved["streak_enabled"]) == (0, False)
    async with sessionmaker() as session:
        settings = Uow(session).settings
        assert await settings.get_int("luck_reminder_hour") == 0
        assert await settings.get_bool("game_streak_bonus_enabled") is False


@pytest.mark.parametrize(
    "body", [{"reminder_hour": 24}, {"reminder_hour": -1}, {"reminder_hour": "9"}]
)
async def test_a_wrong_hour_is_refused(web: TestClient, body: dict) -> None:
    assert "Час напоминания" in await _error(web, "PATCH", "/api/admin/settings", body)


async def test_the_streak_switch_takes_only_true_or_false(web: TestClient) -> None:
    assert await _error(web, "PATCH", "/api/admin/settings", {"streak_enabled": 1})


async def test_a_play_tells_its_streak_bonus(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _tier = await open_game(sessionmaker, prizes=((2, 1),))
    body = {"game_id": game_id, "tier_id": None, "request_id": "streak-0001"}
    resp = await web.post("/api/play", headers=auth(), json=body)
    answer = await resp.json()
    assert (answer["streak_bonus"], answer["streak_days"]) == (0, 0)  # the first day
    state = await (await web.get("/api/state", headers=auth(PLAYER))).json()
    assert "streak" not in json.dumps(state)  # nothing about it before it is given

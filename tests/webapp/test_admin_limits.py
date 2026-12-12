"""The editor's hidden limits and weights for bought tries: set through /api/admin/*, kept in the
database, never shown to the players."""

import json
from datetime import UTC, datetime

from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from tests.webapp.conftest import PLAYER, auth
from tests.webapp.test_admin import _error, _fill_archive, _pool, _send

PLAYER_ID = 7002
LIMITS = {"week_video_cap": 1, "day_bonus_cap": 3, "week_video_budget": 20}


async def _wheel_game(web: TestClient) -> dict:
    """The wheel's entry in the editor: its switch and what its plays really gave."""
    games = (await _send(web, "GET", "/api/admin/editor"))["games"]
    return next(g for g in games if g["kind"] == "wheel")


async def test_the_limits_are_shown_and_saved(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    editor = await _send(web, "GET", "/api/admin/editor")
    assert editor["limits"] == LIMITS
    body = {"week_video_cap": 0, "day_bonus_cap": 5, "week_video_budget": 40}
    saved = await _send(web, "PATCH", "/api/admin/settings", body)
    assert saved["limits"] == body
    async with sessionmaker() as session:
        settings = Uow(session).settings
        assert await settings.get_int("game_week_video_cap") == 0
        assert await settings.get_int("game_week_video_budget") == 40
    message = await _error(web, "PATCH", "/api/admin/settings", {"day_bonus_cap": -1})
    assert "Выигранных попыток в день" in message
    assert "Бюджет" in await _error(web, "PATCH", "/api/admin/settings", {"week_video_budget": "1"})


async def test_a_sector_has_a_weight_for_bought_tries(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _fill_archive(sessionmaker)
    game = await _pool(web)
    assert all(p["paid_weight"] == p["weight"] for p in game["prizes"])
    assert game["paid_average"] == game["average"]
    path = "/api/admin/prizes"
    # a second «3 видео»: the pool already has the wheel's 8 kinds
    added = (await _send(web, "POST", path, {"videos": 3, "weight": 10}))["pool"]["prizes"][-1]
    assert added["paid_weight"] == 10  # without one: the same as the weight
    own = (await _send(web, "POST", path, {"videos": 0, "weight": 5, "paid_weight": 0}))["pool"]
    assert own["prizes"][-1]["paid_weight"] == 0
    edited = (await _send(web, "PATCH", f"/api/admin/prizes/{added['id']}", {"paid_weight": 60}))[
        "pool"
    ]
    prize = next(p for p in edited["prizes"] if p["id"] == added["id"])
    assert (prize["weight"], prize["paid_weight"]) == (10, 60)
    assert edited["paid_average"] > edited["average"]
    message = await _error(web, "PATCH", f"/api/admin/prizes/{added['id']}", {"paid_weight": 101})
    assert "купленных" in message


async def test_a_game_keeps_an_empty_sector(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _fill_archive(sessionmaker)
    game = await _pool(web)
    empty = next(p for p in game["prizes"] if not p["videos"] and not p["tries"])
    message = await _error(web, "PATCH", f"/api/admin/prizes/{empty['id']}", {"videos": 1})
    assert "Пусто" in message
    assert "Пусто" in await _error(web, "DELETE", f"/api/admin/prizes/{empty['id']}")


async def test_the_players_state_has_no_hidden_weights_or_limits(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _fill_archive(sessionmaker)
    resp = await web.get("/api/state", headers=auth(PLAYER))
    text = json.dumps(await resp.json())
    assert "paid_weight" not in text and "capped" not in text and "week_video" not in text


async def test_a_sector_shown_at_0_gets_no_weight_for_bought_tries(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _fill_archive(sessionmaker)
    game = await _pool(web)
    prize = next(p for p in game["prizes"] if p["videos"])
    async with sessionmaker() as session:  # weight 0: an older sector the editor cannot set now
        row = await Uow(session).games.prize(prize["id"])
        assert row is not None
        row.weight, row.paid_weight = 0, 0
        await session.commit()
    path = f"/api/admin/prizes/{prize['id']}"
    assert "вес 0" in await _error(web, "PATCH", path, {"paid_weight": 30})
    shown = (await _send(web, "PATCH", path, {"weight": 5, "paid_weight": 30}))["pool"]
    edited = next(p for p in shown["prizes"] if p["id"] == prize["id"])
    assert (edited["weight"], edited["paid_weight"]) == (5, 30)


async def test_the_editor_shows_what_free_plays_really_gave(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game = await _wheel_game(web)
    assert (game["week_plays"], game["week_videos"]) == (0, 0)
    async with sessionmaker() as session:
        session.add(User(id=PLAYER_ID))
        await session.flush()
        for n, (videos, source) in enumerate(((2, "free"), (0, "bonus"), (5, "bought"))):
            session.add(
                GamePlay(
                    user_id=PLAYER_ID,
                    game_id=game["id"],
                    videos_count=videos,
                    free=source == "free",
                    source=source,
                    request_id=f"w{n}",
                    created_at=datetime.now(UTC).replace(tzinfo=None),
                )
            )
        await session.commit()
    game = await _wheel_game(web)
    assert (game["week_plays"], game["week_videos"]) == (2, 2)  # the bought play is not counted

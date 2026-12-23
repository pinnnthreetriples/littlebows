"""Opening the game is a visit of the day; what is not a person's request leaves no row."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.db.models.visits import DayVisit
from shop_bot.repos.day_visits import DayVisitRepo
from shop_bot.services import day_visits
from shop_bot.webapp import events
from tests.analytics_capture import Recorder
from tests.webapp.conftest import PLAYER, auth


async def visits(maker: async_sessionmaker) -> list[tuple[int, str]]:
    await day_visits.drain()
    async with maker() as session:
        found = await session.execute(select(DayVisit.user_id, DayVisit.place))
        return [(user_id, place) for user_id, place in found]


async def test_a_person_who_opens_the_game_and_does_not_play_leaves_one_row(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    for path in ("/api/state", "/api/plays/last", "/api/state"):
        assert (await web.get(path, headers=auth())).status == 200
    assert await visits(sessionmaker) == [(PLAYER, "game")]


async def test_what_is_not_a_person_s_request_leaves_none(
    web: TestClient, sessionmaker: async_sessionmaker, analytics_events: Recorder
) -> None:
    assert (await web.get("/healthz")).status in (200, 503)
    assert (await web.get("/next/")).status == 200
    assert (await web.get("/api/state")).status == 401
    # the page's own report, sent also as the page is being closed
    sent = await web.post(
        events.PATH, json={"events": [{"name": "game_ready", "props": {}}]}, headers=auth()
    )
    assert sent.status == 204 and analytics_events.events
    assert await visits(sessionmaker) == []


async def test_a_blocked_person_is_no_visitor(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        session.add(User(id=PLAYER, first_name="Анна", banned=True))
        await session.commit()
    assert (await web.get("/api/state", headers=auth())).status == 403
    assert await visits(sessionmaker) == []


async def test_a_database_that_refuses_the_visit_does_not_spoil_the_game(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def locked(*_args: object) -> None:
        raise OperationalError("INSERT", {}, Exception("database is locked"))

    monkeypatch.setattr(DayVisitRepo, "add", locked)
    assert (await web.get("/api/state", headers=auth())).status == 200
    assert await visits(sessionmaker) == []

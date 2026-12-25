"""The server's answer times in the log (webapp/timing.py): one line an hour, by the route's pattern, nobody named."""

import logging

import pytest
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from shop_bot.webapp import timing
from shop_bot.webapp.timing import TIMES, Times
from tests.webapp.conftest import PLAYER, auth


def test_an_hour_makes_one_line_and_starts_again(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.INFO, logger=timing.__name__)
    now = 0.0
    times = Times(clock=lambda: now)
    times.tell()  # nothing was asked: nothing to say
    for ms in range(1, 101):
        times.add("GET /api/state", ms)
    times.add("POST /api/play", 700)
    assert caplog.messages == []
    now = timing.WINDOW_S
    times.add("GET /api/state", 5)
    assert caplog.messages == [
        "Mini App answers in 60 min: GET /api/state 101x 50/95/100 ms; POST /api/play 1x 700/700/700 ms"
    ]
    assert times.by_route == {}


async def test_the_api_is_timed_and_nothing_else(web: TestClient) -> None:
    assert (await web.get("/api/state", headers=auth())).status == 200
    assert (await web.get("/api/state")).status == 401  # refused before the handler: timed too
    await web.get("/healthz")
    await web.get("/api/no-such-thing", headers=auth())
    assert isinstance(web.server, TestServer)
    routes = web.server.app[TIMES].by_route
    assert {route: answers.count for route, answers in routes.items()} == {"GET /api/state": 2}
    assert str(PLAYER) not in repr(routes)


async def test_a_failed_answer_is_timed_and_told_when_the_server_stops(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO, logger=timing.__name__)

    async def broken(request: web.Request) -> web.Response:
        raise web.HTTPBadRequest

    app = web.Application(middlewares=[timing.timed])
    timing.install(app)
    app.router.add_get("/api/thing/{id}", broken)
    async with TestClient(TestServer(app)) as page:
        assert (await page.get("/api/thing/12345")).status == 400
    [line] = caplog.messages
    assert "GET /api/thing/{id} 1x" in line
    assert "12345" not in line

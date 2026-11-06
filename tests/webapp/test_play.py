import asyncio

import pytest
from aiogram import Bot
from aiohttp import ClientResponse
from aiohttp.test_utils import TestClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from shop_bot.webapp import api
from shop_bot.webapp.keys import TASKS
from tests.handlers.harness import RecordingSession
from tests.webapp.conftest import PLAYER, auth, open_game


def _body(game_id: int, tier_id: int | None, request_id: str = "req-00001") -> dict:
    return {"game_id": game_id, "tier_id": tier_id, "request_id": request_id}


async def _post(web: TestClient, body: dict) -> ClientResponse:
    return await web.post("/api/play", headers=auth(), json=body)


async def _delivered(web: TestClient, bot: Bot) -> list[str]:
    """Texts sent to the player once the background deliveries are done."""
    await asyncio.gather(*web.app[TASKS])
    assert isinstance(bot.session, RecordingSession)
    calls = bot.session.calls
    return [
        c.text or "" for c in calls if type(c).__name__ == "SendMessage" and c.chat_id == PLAYER
    ]


async def _plays(maker: async_sessionmaker) -> int:
    async with maker() as session:
        return int(await session.scalar(select(func.count()).select_from(GamePlay)) or 0)


async def test_the_free_play_gives_the_prize_and_sends_it(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    game_id, _ = await open_game(sessionmaker, free_videos=1)
    resp = await _post(web, _body(game_id, None))
    assert resp.status == 200
    body = await resp.json()
    assert (body["game_id"], body["tier_id"], body["product_name"]) == (game_id, None, "1 видео")
    assert (body["stake_cents"], body["price_cents"], body["free"]) == (0, 100, True)
    assert (body["params"], "wallet_cents" in body) == ({"segment": -1}, False)
    assert body["order_id"] and body["play_id"]
    sent = await _delivered(web, bot)
    assert len(sent) == 1 and "https://mega.nz/1" in sent[0]


async def test_a_paid_play_is_a_notice_and_writes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    game_id, tier_id = await open_game(sessionmaker, free_videos=1, prizes=((1, 1),))
    resp = await _post(web, _body(game_id, tier_id))
    assert resp.status == 400
    body = await resp.json()
    assert body["error"] == "notice" and "Платные попытки" in body["message"]
    assert await _plays(sessionmaker) == 0 and await _delivered(web, bot) == []
    assert await (await web.get("/api/plays/last", headers=auth())).json() is None


async def test_replay_returns_the_same_body_and_sends_once(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)  # a replay is never throttled
    game_id, _ = await open_game(sessionmaker, free_videos=2)
    first = await _post(web, _body(game_id, None))
    again = await _post(web, _body(game_id, None))
    assert (first.status, again.status) == (200, 200)
    assert await first.json() == await again.json()
    assert await _plays(sessionmaker) == 1
    assert len(await _delivered(web, bot)) == 1
    other = await _post(web, _body(game_id, None, "req-00002"))  # a new play is throttled
    assert other.status == 400
    assert (await other.json())["error"] == "notice"


async def test_the_free_play_comes_once(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    game_id, _ = await open_game(sessionmaker, free_videos=3)
    body = await (await _post(web, _body(game_id, None))).json()
    assert (body["free"], body["stake_cents"], body["tier_id"]) == (True, 0, None)
    assert (body["params"], body["product_name"]) == ({"segment": -1}, "3 видео")
    again = await _post(web, _body(game_id, None, "req-00003"))
    assert again.status == 400 and "Бесплатная" in (await again.json())["message"]


@pytest.mark.parametrize(
    "body",
    [
        {"game_id": "1", "tier_id": None, "request_id": "req-00001"},
        {"game_id": 1, "tier_id": None, "request_id": "short"},
        {"game_id": 1, "tier_id": None, "request_id": "bad id with spaces"},
        {"game_id": 1, "tier_id": None},
        {"tier_id": None, "request_id": "req-00001"},
        {"game_id": 1, "tier_id": True, "request_id": "req-00001"},
    ],
)
async def test_a_malformed_play_is_a_notice(web: TestClient, body: dict) -> None:
    resp = await _post(web, body)
    assert resp.status == 400
    assert (await resp.json())["error"] == "notice"


async def test_a_game_that_is_off_is_a_notice(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _ = await open_game(sessionmaker, free_videos=1)
    async with sessionmaker() as session:
        game = await Uow(session).games.game(game_id)
        assert game is not None
        game.enabled = False
        await session.commit()
    resp = await _post(web, _body(game_id, None))
    assert resp.status == 400
    assert "недоступна" in (await resp.json())["message"]
    assert await _plays(sessionmaker) == 0


async def test_an_unexpected_failure_is_a_500_notice(
    web: TestClient, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    async def broken(*_args: object, **_kwargs: object) -> None:
        raise RuntimeError("boom")

    monkeypatch.setattr(api, "play", broken)
    resp = await _post(web, _body(1, None))
    assert resp.status == 500
    assert await resp.json() == {
        "error": "notice",
        "message": "Что-то пошло не так, попробуйте ещё раз",
    }
    assert "boom" in caplog.text


async def test_last_play_is_the_latest_one(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _ = await open_game(sessionmaker, free_videos=2)
    assert await (await web.get("/api/plays/last", headers=auth())).json() is None
    played = await (await _post(web, _body(game_id, None))).json()
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last == played and last["product_name"] == "2 видео"


async def test_static_index_and_headers(web: TestClient) -> None:
    index = await web.get("/")
    assert index.status == 200 and "LittleBows" in await index.text()
    assert index.headers["Cache-Control"] == "no-cache"
    csp = index.headers["Content-Security-Policy"]
    assert "script-src 'self' https://telegram.org 'sha256-" in csp
    assert index.headers["X-Content-Type-Options"] == "nosniff"
    assert index.headers["Referrer-Policy"] == "no-referrer"
    font = await web.get("/fonts/manrope-latin.woff2")
    assert font.status == 200 and "immutable" in font.headers["Cache-Control"]
    script = await web.get("/js/api.js")
    assert script.status == 200 and script.headers["Cache-Control"] == "no-cache"
    assert (await web.get("/nope.txt")).status == 404

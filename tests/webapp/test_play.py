import asyncio

import pytest
import respx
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
from tests.handlers.cryptobot_fake import CB_API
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


async def test_paid_play_takes_the_stake_and_sends_the_prize(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    resp = await _post(web, _body(game_id, tier_id))
    assert resp.status == 200
    body = await resp.json()
    assert (body["game_id"], body["tier_id"], body["product_name"]) == (game_id, tier_id, "Товар 1")
    assert (body["stake_cents"], body["price_cents"], body["free"]) == (100, 100, False)
    assert (body["wallet_cents"], body["params"], body["rarity"]) == (900, {"segment": 0}, 2)
    assert body["order_id"] and body["play_id"]
    sent = await _delivered(web, bot)
    assert len(sent) == 1 and "DEMO-1-1" in sent[0]


async def test_shortfall_is_402_and_writes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    game_id, tier_id = await open_game(sessionmaker, balance=30, prizes=((1, 1),))
    resp = await _post(web, _body(game_id, tier_id))
    assert resp.status == 402
    assert await resp.json() == {"error": "shortfall", "need_cents": 70}
    assert await _plays(sessionmaker) == 0 and await _delivered(web, bot) == []
    state = await (await web.get("/api/state", headers=auth())).json()
    assert state["wallet_cents"] == 30
    assert await (await web.get("/api/plays/last", headers=auth())).json() is None


async def test_replay_returns_the_same_body_charges_once_and_sends_once(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)  # a replay is never throttled
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1), (2, 1), (3, 1)))
    first = await _post(web, _body(game_id, tier_id))
    again = await _post(web, _body(game_id, tier_id))
    assert (first.status, again.status) == (200, 200)
    assert await first.json() == await again.json()
    assert await _plays(sessionmaker) == 1
    assert len(await _delivered(web, bot)) == 1
    state = await (await web.get("/api/state", headers=auth())).json()
    assert state["wallet_cents"] == 900
    other = await _post(web, _body(game_id, tier_id, "req-00002"))  # a new play is throttled
    assert other.status == 400
    assert (await other.json())["error"] == "notice"


async def test_free_wheel_play_stops_outside_the_wheel(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _ = await open_game(sessionmaker, free_product=3)
    body = await (await _post(web, _body(game_id, None))).json()
    assert (body["free"], body["stake_cents"], body["tier_id"]) == (True, 0, None)
    assert (body["params"], body["wallet_cents"], body["product_name"]) == (
        {"segment": -1},
        1000,
        "Товар 3",
    )
    again = await (await _post(web, _body(game_id, None, "req-00003"))).json()
    assert again["error"] == "notice" and "Бесплатная" in again["message"]


async def test_the_wheel_segment_counts_the_prizes_the_state_shows(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1), (2, 1)))
    async with sessionmaker() as session:
        await Uow(session).catalog.clear_stock(1)
        await session.commit()
    body = await (await _post(web, _body(game_id, tier_id))).json()
    assert (body["product_name"], body["params"]) == ("Товар 2", {"segment": 0})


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
    game_id, tier_id = await open_game(sessionmaker)
    async with sessionmaker() as session:
        game = await Uow(session).games.game(game_id)
        assert game is not None
        game.enabled = False
        await session.commit()
    resp = await _post(web, _body(game_id, tier_id))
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
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),))
    assert await (await web.get("/api/plays/last", headers=auth())).json() is None
    played = await (await _post(web, _body(game_id, tier_id))).json()
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last == played and last["product_name"] == "Товар 2"


@respx.mock
async def test_topup_through_cryptobot_gives_the_pay_link(web: TestClient) -> None:
    url = "https://t.me/CryptoBot?start=IV9"
    result = {"invoice_id": 9, "bot_invoice_url": url}
    respx.post(f"{CB_API}/createInvoice").respond(json={"ok": True, "result": result})
    resp = await web.post(
        "/api/topup", headers=auth(), json={"method": "cryptobot", "amount_cents": 1500}
    )
    assert resp.status == 200 and await resp.json() == {"pay_url": url}


async def test_topup_refusals_are_notices(web: TestClient) -> None:
    cases = [
        {"method": "stars", "amount_cents": 1500},  # no stars bot in this server
        {"method": "cryptobot", "amount_cents": 10},  # below the minimum
        {"method": "paypal", "amount_cents": 1500},
        {"method": "cryptobot", "amount_cents": "15"},
    ]
    for body in cases:
        resp = await web.post("/api/topup", headers=auth(), json=body)
        assert resp.status == 400 and (await resp.json())["error"] == "notice", body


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

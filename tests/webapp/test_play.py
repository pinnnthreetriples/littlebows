import asyncio
from datetime import datetime

import pytest
from aiogram import Bot
from aiohttp import ClientResponse
from aiohttp.test_utils import TestClient
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from shop_bot.webapp import api
from shop_bot.webapp.keys import TASKS
from tests.handlers.harness import RecordingSession
from tests.webapp.conftest import ADMIN, LINKS, PLAYER, auth, open_game

pytestmark = pytest.mark.usefixtures("new_game_on")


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
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),))
    resp = await _post(web, _body(game_id, None))
    assert resp.status == 200
    body = await resp.json()
    assert (body["game_id"], body["tier_id"], body["product_name"]) == (game_id, tier_id, "2 видео")
    assert (body["videos"], body["price_cents"], body["free"], body["tries"]) == (2, 200, True, 0)
    assert body["params"] == {"segment": 0} and "stake_cents" not in body
    assert body["order_id"] and body["play_id"]
    sent = await _delivered(web, bot)
    assert len(sent) == 1 and len(set(LINKS) & set(sent[0].splitlines())) == 2


async def test_the_videos_wait_until_the_page_shows_the_prize(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(api, "REVEAL_WAIT", 30.0)
    game_id, _ = await open_game(sessionmaker, prizes=((2, 1),))
    body = await (await _post(web, _body(game_id, None))).json()
    await asyncio.sleep(0.05)  # the wheel still spins: nothing in the chat yet
    assert isinstance(bot.session, RecordingSession)
    assert not [c for c in bot.session.calls if type(c).__name__ == "SendMessage"]
    other = await web.post(
        "/api/play/shown", headers=auth(PLAYER + 1), json={"order_id": body["order_id"]}
    )
    assert other.status == 200 and web.app[api.REVEALS]  # someone else's word changes nothing
    resp = await web.post("/api/play/shown", headers=auth(), json={"order_id": body["order_id"]})
    assert resp.status == 200
    sent = await _delivered(web, bot)
    assert len(sent) == 1 and len(set(LINKS) & set(sent[0].splitlines())) == 2


async def test_a_prize_never_shown_still_goes_out(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(api, "REVEAL_WAIT", 0.05)
    game_id, _ = await open_game(sessionmaker, prizes=((2, 1),))
    await _post(web, _body(game_id, None))
    sent = await _delivered(web, bot)
    assert len(sent) == 1 and not web.app[api.REVEALS]


async def test_with_the_free_try_spent_a_bought_try_is_used(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _ = await open_game(sessionmaker, tries=2, prizes=((1, 1),))
    first = await (await _post(web, _body(game_id, None))).json()
    second = await (await _post(web, _body(game_id, None, "req-00002"))).json()
    third = await (await _post(web, _body(game_id, None, "req-00003"))).json()
    assert [(p["free"], p["tries"]) for p in (first, second, third)] == [
        (True, 2),
        (False, 1),
        (False, 0),
    ]
    out = await _post(web, _body(game_id, None, "req-00004"))
    body = await out.json()
    assert out.status == 400 and body["error"] == "no_tries"
    assert "Попытки закончились" in body["message"]
    assert await _plays(sessionmaker) == 3


async def test_no_free_try_and_no_bought_ones_is_a_no_tries_answer_and_writes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    game_id, _ = await open_game(sessionmaker, prizes=((1, 1),))
    await _post(web, _body(game_id, None))
    resp = await _post(web, _body(game_id, None, "req-00002"))
    assert resp.status == 400 and (await resp.json())["error"] == "no_tries"
    assert await _plays(sessionmaker) == 1 and len(await _delivered(web, bot)) == 1


async def test_a_new_day_brings_the_free_try_back(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    game_id, _ = await open_game(sessionmaker, prizes=((1, 1),))
    monkeypatch.setattr(api, "local_now", lambda _config: datetime(2026, 11, 6, 23, 59, 59))
    assert (await _post(web, _body(game_id, None))).status == 200
    assert (await _post(web, _body(game_id, None, "req-00002"))).status == 400
    monkeypatch.setattr(api, "local_now", lambda _config: datetime(2026, 11, 7, 0, 0, 0))
    body = await (await _post(web, _body(game_id, None, "req-00003"))).json()
    assert body["free"] is True


async def test_replay_returns_the_same_body_and_sends_once(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)  # a replay is never throttled
    game_id, _ = await open_game(sessionmaker, tries=3)
    first = await _post(web, _body(game_id, None))
    again = await _post(web, _body(game_id, None))
    assert (first.status, again.status) == (200, 200)
    assert await first.json() == await again.json()
    assert await _plays(sessionmaker) == 1
    assert len(await _delivered(web, bot)) == 1
    other = await _post(web, _body(game_id, None, "req-00002"))  # a new play is throttled
    assert other.status == 400
    assert (await other.json())["error"] == "notice"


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
    game_id, _ = await open_game(sessionmaker)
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
        "message": "Что-то пошло не так, попробуй ещё раз",
    }
    assert "boom" in caplog.text


async def test_last_play_is_the_latest_one(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _ = await open_game(sessionmaker, prizes=((2, 1),))
    assert await (await web.get("/api/plays/last", headers=auth())).json() is None
    played = await (await _post(web, _body(game_id, None))).json()
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last == played and last["product_name"] == "2 видео"


async def test_an_old_play_is_not_offered_again_on_entry(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _ = await open_game(sessionmaker, prizes=((2, 1),))
    await _post(web, _body(game_id, None))
    async with sessionmaker() as session, session.begin():
        await session.execute(update(GamePlay).values(created_at=datetime(2026, 1, 1)))
    assert await (await web.get("/api/plays/last", headers=auth())).json() is None


@pytest.mark.usefixtures("no_streak")
async def test_the_page_says_nothing_about_who_plays_or_what_is_won(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The owner's practice and its made-up player live on the page alone: a player who sends their
    words with a play gets the usual one, and with no try left none at all."""
    game_id, _ = await open_game(sessionmaker, prizes=((1, 1),))
    lies = {"admin": True, "practice": True, "pretend": {"tries": 9, "stars": 999, "keys": 9}}
    lies |= {"videos": 10, "won_tries": 5, "discount": 90, "sector": 0, "free": True, "tries": 9}
    lies |= {"user_id": ADMIN, "source": "bonus", "stars_balance": 999}
    first = await (await _post(web, _body(game_id, None) | lies)).json()
    assert (first["videos"], first["won_tries"], first["discount"], first["tries"]) == (1, 0, 0, 0)
    pays = (({}, "no_tries"), ({"pay": "stars", "price": 0}, "price_changed"))
    pays += (({"pay": "stars", "price": 10_000}, "no_stars"),)
    for n, (pay, refusal) in enumerate(pays):
        again = await _post(web, _body(game_id, None, f"req-lie-{n}") | lies | pay)
        assert (await again.json())["error"] == refusal, pay
    assert await _plays(sessionmaker) == 1
    async with sessionmaker() as session:
        user = await Uow(session).users.get(PLAYER)
        assert user is not None
        assert (user.game_tries, user.bonus_tries, user.game_stars, user.game_keys) == (0, 0, 0, 0)

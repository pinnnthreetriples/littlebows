"""A coupon in the Mini App: the play answer with the deal to buy, the chat's screen once the
prize is shown, the lobby's offer, and the owner's editor that makes a discount prize."""

import asyncio

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games.new_game import SWITCH
from shop_bot.webapp import api
from shop_bot.webapp.keys import TASKS
from tests.handlers.harness import RecordingSession
from tests.handlers.harness_calls import as_plain
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.test_admin import _error, _fill_archive, _send


async def _game(maker: async_sessionmaker, percent: int = 25) -> int:
    """A wheel of 2 videos (weight 1) and a coupon (weight 1 000 000, so it wins)."""
    game_id, tier_id = await open_game(maker, prizes=((2, 1),))
    async with maker() as session:
        uow = Uow(session)
        prize = await uow.games.add_prize(tier_id, 0, 1_000_000, discount_pct=percent)
        prize.coupon = True
        await uow.commit()
    return game_id


async def _play(web: TestClient, game_id: int, request: str = "req-disc-01") -> dict:
    body = {"game_id": game_id, "tier_id": None, "request_id": request}
    resp = await web.post("/api/play", headers=auth(), json=body)
    assert resp.status == 200, await resp.text()
    return await resp.json()


def _sent(bot: Bot) -> list[str]:
    assert isinstance(bot.session, RecordingSession)
    return [
        as_plain(c).text
        for c in bot.session.calls
        if type(c).__name__ in ("SendMessage", "SendRichMessage") and c.chat_id == PLAYER
    ]


@pytest.mark.usefixtures("new_game_on")
async def test_the_wheel_shows_the_sector_and_the_play_answers_with_the_deal(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id = await _game(sessionmaker)
    state = await (await web.get("/api/state", headers=auth())).json()
    prizes = next(g for g in state["games"] if g["kind"] == "wheel")["tiers"][0]["prizes"]
    assert [(p["videos"], p["discount"], p["name"], p["rarity"]) for p in prizes] == [
        (2, 0, "2 видео", 2),  # alone among the prizes of videos, as without the discount
        (0, 25, "Купон 25%", 1),
    ]
    assert state["offer"] is None
    body = await _play(web, game_id)
    assert (body["discount"], body["videos"], body["won_tries"], body["order_id"]) == (
        25,
        0,
        0,
        None,
    )
    assert (body["product_name"], body["rarity"], body["coupon"]) == ("Купон 25%", 1, True)
    offer = body["offer"]
    assert (offer["percent"], offer["won"]) == (25, True) and 86000 < offer["left"] <= 86400
    first = offer["options"][0]
    assert (first["count"], first["hot"]) == (5, True)
    assert (first["price"], first["was"]) == ("300⭐", "400⭐")  # 5 × 80 ⭐ less a quarter
    assert first["url"] == "https://t.me/shop_test_bot?start=videos_5"
    assert offer["tip"] == {"one": "20⭐", "many": "100⭐", "count": "5"}
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert (last["play_id"], last["discount"]) == (body["play_id"], 25)
    assert last["offer"]["options"] == offer["options"]
    again = await (await web.get("/api/state", headers=auth())).json()
    assert again["offer"]["percent"] == 25  # the lobby's badge


async def test_the_closed_game_gets_the_offer_without_its_scope(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(settings.DEFAULTS, SWITCH, "1")
    await _play(web, await _game(sessionmaker))
    monkeypatch.setitem(settings.DEFAULTS, SWITCH, "0")
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    state = await (await web.get("/api/state", headers=auth())).json()
    assert "scope" not in last["offer"] and "scope" not in state["offer"]


@pytest.mark.usefixtures("new_game_on")
async def test_the_new_game_learns_the_discount_is_for_regular_videos(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _play(web, await _game(sessionmaker))
    assert body["offer"]["scope"] == "video"  # services/personal_discount.py SCOPE
    state = await (await web.get("/api/state", headers=auth())).json()
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert (state["offer"]["scope"], last["offer"]["scope"]) == ("video", "video")


@pytest.mark.usefixtures("new_game_on")
async def test_the_chat_gets_the_screen_once_and_a_replay_sends_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    game_id = await _game(sessionmaker)
    await _play(web, game_id)
    await asyncio.gather(*web.app[TASKS])
    [text] = _sent(bot)
    assert text.startswith("🎉 Анна, тебе выпала скидка 25%!")
    assert "На 1 видео она сэкономит 20⭐, на 5 видео — уже 100⭐. Бери от 5!" in text
    replay = await _play(web, game_id)
    await asyncio.gather(*web.app[TASKS])
    assert replay["discount"] == 25 and len(_sent(bot)) == 1


@pytest.mark.usefixtures("new_game_on")
async def test_the_screen_waits_until_the_page_shows_the_prize(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(api, "REVEAL_WAIT", 30.0)
    game_id = await _game(sessionmaker)
    body = await _play(web, game_id)
    await asyncio.sleep(0.05)  # the wheel still spins: nothing in the chat yet
    assert _sent(bot) == [] and web.app[api.REVEALS]
    shown = {"order_id": None, "play_id": body["play_id"]}
    other = await web.post("/api/play/shown", headers=auth(PLAYER + 1), json=shown)
    assert other.status == 200 and web.app[api.REVEALS]  # someone else's word changes nothing
    assert (await web.post("/api/play/shown", headers=auth(), json=shown)).status == 200
    await asyncio.gather(*web.app[TASKS])
    assert len(_sent(bot)) == 1 and not web.app[api.REVEALS]


async def test_an_old_page_that_names_only_the_order_still_works(web: TestClient) -> None:
    resp = await web.post("/api/play/shown", headers=auth(), json={"order_id": 12345})
    assert resp.status == 200
    bad = await web.post("/api/play/shown", headers=auth(), json={"play_id": "7"})
    assert bad.status == 400


async def test_the_owner_makes_a_sector_a_discount_in_the_editor(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _fill_archive(sessionmaker)
    path = "/api/admin/prizes"
    made = (await _send(web, "POST", path, {"videos": 0, "discount": 25, "weight": 8}))["pool"]
    new = made["prizes"][-1]
    assert (new["discount"], new["videos"], new["tries"], new["name"]) == (25, 0, 0, "Скидка 25%")
    assert (new["weight"], new["paid_weight"]) == (8, 8)
    one = f"/api/admin/prizes/{new['id']}"
    changed = (await _send(web, "PATCH", one, {"discount": 50, "paid_weight": 1}))["pool"]
    assert [
        (p["discount"], p["paid_weight"]) for p in changed["prizes"] if p["id"] == new["id"]
    ] == [(50, 1)]
    assert "от 0 до 90" in await _error(web, "PATCH", one, {"discount": 91})
    assert "что-то одно" in await _error(web, "PATCH", one, {"discount": 50, "videos": 1})
    assert "что-то одно" in await _error(
        web, "POST", path, {"videos": 1, "discount": 5, "weight": 1}
    )
    emptied = (await _send(web, "PATCH", one, {"discount": 0}))["pool"]
    assert [p["name"] for p in emptied["prizes"] if p["id"] == new["id"]] == ["Пусто"]

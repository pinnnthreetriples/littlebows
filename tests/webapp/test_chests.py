"""The newbie's three chests: the scenario's video as a choice of one free chest, all three for
stars, or a key; held like a deck, settled once, the first video when time runs out."""

import json

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games import chests
from shop_bot.services.games.deck import settle_expired
from tests.unit.starter_fakes import STARTER
from tests.webapp.chest_helpers import chest_row, owned, pick, to_the_video
from tests.webapp.conftest import auth
from tests.webapp.deck_helpers import age_play, choose, give, moves, sent, user_row

pytestmark = pytest.mark.usefixtures("new_game_on", "chests_on")
OFFER = "🎉 Анна, видео твоё!"


async def test_the_video_comes_as_three_closed_chests(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    body = await to_the_video(web, sessionmaker)
    assert body["held"] is True and "cards" not in body
    assert body["chests"]["count"] == 3 and body["chests"]["price"] == 120
    assert 0 < body["chests"]["left"] <= 15 * 60
    assert not any(url in json.dumps(body) for url in STARTER)  # the page cannot peek
    lines, status, mine = await owned(sessionmaker, body["order_id"])
    assert len(set(lines)) == 3 and set(lines) <= set(STARTER[:3]) and status == "delivering"
    shown = {"order_id": body["order_id"], "play_id": body["play_id"]}
    assert (await web.post("/api/play/shown", headers=auth(), json=shown)).status == 200
    assert await sent(web, bot) == []  # nothing leaves before the choice
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last["chests"] == body["chests"] | {"left": last["chests"]["left"]}


async def test_one_chest_is_free_and_the_others_go_back(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    body = await to_the_video(web, sessionmaker)
    before, _, _ = await owned(sessionmaker, body["order_id"])
    resp = await pick(web, body["play_id"], "one", 1)
    answer = await resp.json()
    assert resp.status == 200 and answer["outcome"] == "one" and answer["chest"] == 1
    lines, status, mine = await owned(sessionmaker, body["order_id"])
    assert lines == [before[1]] and mine == 1 and status != "cancelled"
    texts = await sent(web, bot)
    assert texts[-1].startswith(OFFER)  # the scenario's offer follows the choice
    again = await (await pick(web, body["play_id"], "sell")).json()
    assert again["outcome"] == "one" and (await user_row(sessionmaker)).game_keys == 0
    assert await sent(web, bot) == texts  # a repeat changes and sends nothing


async def test_open_all_takes_the_stars_once(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    body = await to_the_video(web, sessionmaker)
    resp = await pick(web, body["play_id"], "all")
    assert resp.status == 400 and (await resp.json())["error"] == "no_stars"
    assert (await chest_row(sessionmaker, body["play_id"])).outcome is None  # still waiting
    await give(sessionmaker, stars=200)
    both = [await pick(web, body["play_id"], "all") for _ in range(2)]  # a tap and its repeat
    answers = [await r.json() for r in both]
    assert all(r.status == 200 for r in both) and {a["outcome"] for a in answers} == {"all"}
    assert [a["stars_balance"] for a in answers] == [80, 80]
    assert await moves(sessionmaker) == [("chests", -120, body["play_id"])]
    lines, _, mine = await owned(sessionmaker, body["order_id"])
    assert len(lines) == 3 and mine == 3
    assert (await chest_row(sessionmaker, body["play_id"])).paid == 120
    assert (await sent(web, bot))[-1].startswith(OFFER)


async def test_selling_gives_one_key_and_no_video(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    body = await to_the_video(web, sessionmaker)
    answer = await (await pick(web, body["play_id"], "sell")).json()
    assert answer["outcome"] == "sell" and answer["keys"] == 1
    _, status, mine = await owned(sessionmaker, body["order_id"])
    assert status == "cancelled" and mine == 0
    assert [t for t in await sent(web, bot) if not t.startswith(OFFER)] == []
    assert (await sent(web, bot))[-1].startswith(OFFER)


async def test_time_up_gives_the_first_video(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    body = await to_the_video(web, sessionmaker)
    before, _, _ = await owned(sessionmaker, body["order_id"])
    await age_play(sessionmaker, body["play_id"], 16)
    late = await pick(web, body["play_id"], "one", 2)
    assert late.status == 400 and "первое видео" in (await late.json())["message"]
    async with sessionmaker() as session:
        await settle_expired(Uow(session), bot, sessionmaker, config)
    lines, _, mine = await owned(sessionmaker, body["order_id"])
    assert lines == before[:1] and mine == 1
    assert (await chest_row(sessionmaker, body["play_id"])).outcome == "late"
    answer = await (await pick(web, body["play_id"], "all")).json()
    assert answer["outcome"] == "late"  # settled: the answer, not a charge


async def test_a_chest_is_not_a_deck_and_a_bad_chest_is_refused(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker)
    assert (await choose(web, body["play_id"], [])).status == 400
    assert (await pick(web, body["play_id"], "one", 3)).status == 400
    assert (await pick(web, body["play_id"], "one")).status == 400
    assert (await pick(web, body["play_id"], "open")).status == 400
    assert (await pick(web, body["play_id"], "one", 0, user_id=7002)).status == 400
    assert (await chest_row(sessionmaker, body["play_id"])).outcome is None


async def test_fewer_than_three_gifts_give_the_video_as_before(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker, gifts=2)
    assert "chests" not in body and len(body["cards"]) == 1


async def test_the_switch_off_gives_the_video_as_before(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(settings.DEFAULTS, chests.SWITCH, "0")
    body = await to_the_video(web, sessionmaker)
    assert "chests" not in body and len(body["cards"]) == 1


async def test_the_choice_is_404_while_the_new_game_is_off(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    body = await to_the_video(web, sessionmaker)
    monkeypatch.setitem(settings.DEFAULTS, "new_games_enabled", "0")
    assert (await pick(web, body["play_id"], "one", 0)).status == 404


@pytest.mark.parametrize(("action", "chest"), [("one", 1), ("all", None), ("sell", None)])
async def test_the_choice_brings_the_newbie_offer_at_once(
    web: TestClient, sessionmaker: async_sessionmaker, action: str, chest: int | None
) -> None:
    """The scenario ended at the play: its answer and the choice's both carry the offer (the
    lobby's badge right away), the same as the state's."""
    body = await to_the_video(web, sessionmaker)
    await give(sessionmaker, stars=200)
    answer = await (await pick(web, body["play_id"], action, chest)).json()
    state = await (await web.get("/api/state", headers=auth())).json()
    assert answer["offer"] is not None and answer["offer"]["percent"] > 0
    assert answer["offer"]["percent"] == state["offer"]["percent"] == body["offer"]["percent"]
    again = await (await pick(web, body["play_id"], "sell")).json()  # a repeat: the same offer
    assert again["offer"]["percent"] == answer["offer"]["percent"]

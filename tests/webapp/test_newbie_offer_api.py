"""The Mini App's play that ends a newbie's scenario: the video goes to the chat, then the offer."""

import asyncio

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.webapp.keys import TASKS
from tests.handlers.harness import RecordingSession
from tests.handlers.harness_calls import as_plain
from tests.limits_off import set_enabled
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.contract_shapes import check

pytestmark = pytest.mark.usefixtures("new_game_on")


async def _only_scenario_c(maker: async_sessionmaker, tier_id: int) -> None:
    """«Сценарий В» (+1, +1, video) alone, and the wheel can give +1."""
    async with maker() as session:
        uow = Uow(session)
        await uow.games.add_prize(tier_id, 0, 1, tries_count=1)
        for scenario in await uow.scenarios.scenarios():
            await set_enabled(uow, scenario.id, scenario.title == "Сценарий В")
        await uow.commit()


async def _texts(web: TestClient, bot: Bot) -> list[str]:
    await asyncio.gather(*web.app[TASKS])
    assert isinstance(bot.session, RecordingSession)
    return [
        as_plain(c).text
        for c in bot.session.calls
        if type(c).__name__ in ("SendMessage", "SendRichMessage") and c.chat_id == PLAYER
    ]


async def test_the_offer_follows_the_scenarios_video_once(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await _only_scenario_c(sessionmaker, tier_id)
    bodies = []
    for n in range(3):
        body = {"game_id": game_id, "tier_id": None, "request_id": f"req-0000{n}"}
        resp = await web.post("/api/play", headers=auth(), json=body)
        assert resp.status == 200
        bodies.append(await resp.json())
    assert [b["videos"] for b in bodies] == [0, 0, 1]
    sent = await _texts(web, bot)
    assert len(sent) == 2 and "https://mega.nz/" in sent[0]  # the video first
    assert sent[-1].startswith("🎉 Анна, видео твоё! Сутки действует скидка 50%")
    replay = {"game_id": game_id, "tier_id": None, "request_id": "req-00002"}
    assert (await web.post("/api/play", headers=auth(), json=replay)).status == 200
    assert len(await _texts(web, bot)) == 2  # a replay sends nothing again


async def test_the_page_gets_the_offer_after_that_win_and_in_the_lobby(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await _only_scenario_c(sessionmaker, tier_id)
    assert (await (await web.get("/api/state", headers=auth())).json())["offer"] is None
    bodies = []
    for n in range(3):
        body = {"game_id": game_id, "tier_id": None, "request_id": f"req-0000{n}"}
        bodies.append(await (await web.post("/api/play", headers=auth(), json=body)).json())
    assert [b["offer"] is None for b in bodies] == [True, True, False]
    offer = bodies[-1]["offer"]
    check(bodies[-1], "Play")  # the newbie's discount has a video's price and no counts
    assert offer["percent"] == 50 and 86000 < offer["left"] <= 86400
    assert offer["video_stars"] == 80  # one video, by the default price
    assert offer["videos_url"] == "https://t.me/shop_test_bot?start=videos"
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last["play_id"] == bodies[-1]["play_id"] and last["offer"]["percent"] == 50
    state = await (await web.get("/api/state", headers=auth())).json()
    assert state["offer"]["percent"] == 50  # the lobby's badge
    check(state, "ServerState")

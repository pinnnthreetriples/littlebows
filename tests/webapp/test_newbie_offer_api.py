"""The Mini App's play that ends a newbie's scenario: the video goes to the chat, then the offer."""

import asyncio

from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.games.scenarios import set_enabled
from shop_bot.webapp.keys import TASKS
from tests.handlers.harness import RecordingSession
from tests.webapp.conftest import PLAYER, auth, open_game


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
        c.text or ""
        for c in bot.session.calls
        if type(c).__name__ == "SendMessage" and c.chat_id == PLAYER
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

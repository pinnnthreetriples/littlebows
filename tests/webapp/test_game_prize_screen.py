"""A video won in a game reaches the chat as a prize, not as a purchase."""

import asyncio

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.webapp.keys import TASKS
from tests.handlers.harness import RecordingSession
from tests.webapp.conftest import PLAYER, auth, open_game

pytestmark = pytest.mark.usefixtures("new_game_on")


async def _sent(web: TestClient, bot: Bot) -> list[str]:
    await asyncio.gather(*web.app[TASKS])
    assert isinstance(bot.session, RecordingSession)
    return [
        c.text or ""
        for c in bot.session.calls
        if type(c).__name__ == "SendMessage" and c.chat_id == PLAYER
    ]


async def test_a_won_video_is_a_prize_not_a_purchase(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    game_id, _ = await open_game(sessionmaker, prizes=((1, 1),))
    body = {"game_id": game_id, "tier_id": None, "request_id": "req-prize-1"}
    assert (await web.post("/api/play", headers=auth(), json=body)).status == 200
    [text] = await _sent(web, bot)
    assert "Спасибо за покупку" not in text
    assert text.startswith("🎁 Видео твоё — приз колеса удачи. Смотри:")
    assert "Заказ №" not in text and "Твои видео" not in text  # no purchase head after it

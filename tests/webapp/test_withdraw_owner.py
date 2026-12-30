"""The stars withdrawal's owner side: the payout and the owner's message, and the settings of the
editor."""

from typing import Any

import pytest
from aiogram import Bot
from aiogram.types import InlineKeyboardMarkup
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.room import Payout
from shop_bot.services.games import pay_out
from tests.handlers.harness import RecordingSession
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.withdraw_helpers import MIN, ready, state, take, wager_once

pytestmark = pytest.mark.usefixtures("new_game_on")


def _sent(bot: Bot, chat_id: int) -> list[Any]:
    assert isinstance(bot.session, RecordingSession)
    return [
        c
        for c in bot.session.calls
        if type(c).__name__ in ("SendMessage", "SendRichMessage") and c.chat_id == chat_id
    ]


async def _payouts(maker: async_sessionmaker) -> list[Payout]:
    async with maker() as session:
        return list(await session.scalars(select(Payout).order_by(Payout.id)))


async def test_a_withdrawal_writes_a_payout_and_tells_the_owner(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await open_game(sessionmaker)
    await ready(sessionmaker, stars=650)
    await take(web)
    [payout] = await _payouts(sessionmaker)
    assert (payout.user_id, payout.amount, payout.status, payout.request_id) == (
        PLAYER,
        650,
        "new",
        "wd-req-00001",
    )
    [message] = _sent(bot, ADMIN)
    assert "⭐ 650" in (message.text or "") and f"id {PLAYER}" in (message.text or "")
    markup = message.reply_markup
    assert isinstance(markup, InlineKeyboardMarkup)
    button = markup.inline_keyboard[0][0]
    assert button.text == "✅ Отправил" and button.callback_data == pay_out.sent_button(payout.id)
    await take(web)  # a repeat tells nobody again
    assert len(_sent(bot, ADMIN)) == 1 and len(await _payouts(sessionmaker)) == 1


async def _put(web: TestClient, least: object, user: int = ADMIN):
    body = {
        "sectors": [{"stars": s, "weight": 1} for s in (1, 2, 3, 4)],
        "packs": [50],
        "withdraw_min": least,
    }
    return await web.put("/api/admin/room", json=body, headers=auth(user))


@pytest.mark.parametrize("least", [0, 100_001, 1.5, True, "500", None])
async def test_the_editor_refuses_a_bad_minimum(web: TestClient, least: object) -> None:
    resp = await _put(web, least)
    assert resp.status == 400 and (await resp.json())["message"]
    saved = await (await web.get("/api/admin/room", headers=auth(ADMIN))).json()
    assert saved["withdraw_min"] == MIN


async def test_the_editor_saves_the_minimum_and_the_players_see_it(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    resp = await _put(web, 100_000)
    saved = await resp.json()
    assert resp.status == 200 and saved["withdraw_min"] == 100_000
    assert saved["limits"]["withdraw_min_max"] == 100_000
    assert "withdraw_days" not in saved and "withdraw_days_max" not in saved["limits"]
    assert (await state(web))["min"] == 100_000
    resp = await _put(web, 1)
    assert resp.status == 200 and (await state(web))["min"] == 1


async def test_removed_withdraw_days_field_is_refused(web: TestClient) -> None:
    body = {
        "sectors": [{"stars": s, "weight": 1} for s in (1, 2, 3, 4)],
        "packs": [50],
        "withdraw_days": 30,
        "withdraw_min": 500,
    }
    assert (await web.put("/api/admin/room", json=body, headers=auth(ADMIN))).status == 400


@pytest.fixture(autouse=True)
async def _wager_once(sessionmaker: async_sessionmaker) -> None:
    """These tests are of the withdrawal, not of its wagering gate (test_withdraw_antifraud)."""
    await wager_once(sessionmaker)

"""The stars withdrawal's owner side: the payout and the owner's message, the day-21 message of the bot
(once per window, only while the game is open) and the settings of the editor."""

from typing import Any

import pytest
from aiogram import Bot
from aiogram.types import InlineKeyboardMarkup
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.room import Payout
from shop_bot.repos.uow import Uow
from shop_bot.services.games import pay_out
from shop_bot.services.games.withdraw_notice import send_notices
from tests.handlers.harness import RecordingSession
from tests.handlers.harness_calls import as_plain
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.withdraw_helpers import (
    DAYS,
    MIN,
    deposit,
    enter,
    give,
    ready,
    state,
    take,
    wager_once,
    window,
)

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


async def _notify(maker: async_sessionmaker, bot: Bot, config: Settings) -> int:
    async with maker() as session:
        return await send_notices(Uow(session), bot, config)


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


async def test_the_day_21_message_goes_once_per_window(
    sessionmaker: async_sessionmaker, web: TestClient, bot: Bot, config: Settings
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=600)
    await deposit(sessionmaker, stars=50, wager=1800)  # 1200 for this window, 600 more for the next
    await window(sessionmaker, DAYS - 1)
    assert await _notify(sessionmaker, bot, config) == 0  # the days are not over
    await window(sessionmaker, DAYS + 1)
    assert await _notify(sessionmaker, bot, config) == 1
    assert await _notify(sessionmaker, bot, config) == 0  # once
    [message] = _sent(bot, PLAYER)
    text = as_plain(message).text
    assert "Прошло 21 день" in text and "Звёзды можно вывести" in text
    markup = message.reply_markup
    assert isinstance(markup, InlineKeyboardMarkup)
    assert markup.inline_keyboard[0][0].web_app is not None
    assert markup.inline_keyboard[0][0].web_app.url == "https://games.test/next/?open=withdraw"
    await take(web)  # a new window is a new message
    await give(sessionmaker, keys=1, stars=600)
    await enter(web)
    await window(sessionmaker, DAYS + 1)
    assert await _notify(sessionmaker, bot, config) == 1
    assert len(_sent(bot, PLAYER)) == 2


async def test_the_day_21_message_waits_for_the_minimum(
    sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=MIN - 1)
    await deposit(sessionmaker, wager=2 * MIN)
    await window(sessionmaker, DAYS + 1)
    assert await _notify(sessionmaker, bot, config) == 0  # nothing to take out yet
    await give(sessionmaker, keys=1, stars=MIN)
    assert await _notify(sessionmaker, bot, config) == 1
    assert len(_sent(bot, PLAYER)) == 1


async def test_telegrams_wait_keeps_the_day_21_message_for_the_next_tick(
    sessionmaker: async_sessionmaker, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    from shop_bot.services.games import withdraw_notice
    from shop_bot.services.messenger import RetryLater

    async def busy(*_: object) -> None:
        raise RetryLater(0)

    await open_game(sessionmaker)
    await ready(sessionmaker, stars=MIN)
    with monkeypatch.context() as patch:
        patch.setattr(withdraw_notice, "send_screen", busy)
        assert await _notify(sessionmaker, bot, config) == 0
    assert await _notify(sessionmaker, bot, config) == 1
    assert len(_sent(bot, PLAYER)) == 1


async def test_no_day_21_message_while_the_game_is_closed(
    sessionmaker: async_sessionmaker, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    from shop_bot.repos import settings
    from shop_bot.services.games.new_game import SWITCH

    monkeypatch.setitem(settings.DEFAULTS, SWITCH, "0")
    await open_game(sessionmaker)
    await ready(sessionmaker)
    assert await _notify(sessionmaker, bot, config) == 0
    assert _sent(bot, PLAYER) == []


async def _put(web: TestClient, days: object, least: object, user: int = ADMIN):
    body = {
        "sectors": [{"stars": s, "weight": 1} for s in (1, 2, 3, 4)],
        "packs": [50],
        "withdraw_days": days,
        "withdraw_min": least,
    }
    return await web.put("/api/admin/room", json=body, headers=auth(user))


@pytest.mark.parametrize(
    ("days", "least"),
    [(0, 100), (366, 100), (True, 100), ("21", 100), (21, 0), (21, 100_001), (21, 1.5), (21, None)],
)
async def test_the_editor_refuses_a_bad_window(
    web: TestClient, days: object, least: object
) -> None:
    resp = await _put(web, days, least)
    assert resp.status == 400 and (await resp.json())["message"]
    saved = await (await web.get("/api/admin/room", headers=auth(ADMIN))).json()
    assert (saved["withdraw_days"], saved["withdraw_min"]) == (DAYS, MIN)


async def test_the_editor_saves_the_window_and_the_players_see_it(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    resp = await _put(web, 365, 100_000)
    saved = await resp.json()
    assert resp.status == 200 and (saved["withdraw_days"], saved["withdraw_min"]) == (365, 100_000)
    assert (
        saved["limits"]["withdraw_days_max"] == 365
        and saved["limits"]["withdraw_min_max"] == 100_000
    )
    seen = await state(web)
    assert (seen["days"], seen["min"]) == (365, 100_000)
    resp = await _put(web, 1, 1)
    assert resp.status == 200 and (await state(web))["days"] == 1
    # the days count from the entry: with a key the window is one day long now
    await give(sessionmaker, keys=1)
    assert 0 < (await enter(web))["withdraw"]["left"] <= 86400


async def test_one_of_the_two_numbers_alone_is_refused(web: TestClient) -> None:
    body = {
        "sectors": [{"stars": s, "weight": 1} for s in (1, 2, 3, 4)],
        "packs": [50],
        "withdraw_days": 30,
    }
    assert (await web.put("/api/admin/room", json=body, headers=auth(ADMIN))).status == 400


@pytest.fixture(autouse=True)
async def _wager_once(sessionmaker: async_sessionmaker) -> None:
    """These tests are of the withdrawal, not of its wagering gate (test_withdraw_antifraud)."""
    await wager_once(sessionmaker)

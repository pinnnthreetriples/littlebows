"""Withdrawal antifraud: deposit/wager gate, hashed IP/device signal matching, payout dossier,
reject button, and zb2antifraud migration."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from aiogram import Bot
from aiogram.types import InlineKeyboardMarkup
from aiohttp.test_utils import TestClient
from alembic import command
from alembic.config import Config
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.db.models.room import Payout, StarMove
from shop_bot.repos.uow import Uow
from shop_bot.services.games.pay_out import reject_button, sent_button
from tests.handlers.harness import RecordingSession
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.deck_helpers import give, user_row
from tests.webapp.withdraw_helpers import DAYS, MIN, deposit, take, window

pytestmark = pytest.mark.usefixtures("new_game_on")


def _sent(bot: Bot, chat_id: int) -> list:
    assert isinstance(bot.session, RecordingSession)
    return [
        c for c in bot.session.calls if type(c).__name__ == "SendMessage" and c.chat_id == chat_id
    ]


async def test_zero_deposit_player_is_refused_withdrawal(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=MIN + 50)
    await window(sessionmaker, DAYS + 1)
    resp = await take(web)
    body = await resp.json()
    assert resp.status == 400 and body["error"] == "deposit_required"
    assert (await user_row(sessionmaker)).game_stars == MIN + 50


async def test_wager_gate_blocks_until_required_play_volume_is_reached(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=200)
    await deposit(sessionmaker, stars=50)
    await window(sessionmaker, DAYS + 1)
    async with sessionmaker() as session:
        await Uow(session).settings.set("withdraw_wager_x", "2")
        await session.commit()
    resp = await take(web, "wager-req-001")
    body = await resp.json()
    assert resp.status == 400 and body["error"] == "wager_required" and "400" in body["message"]
    async with sessionmaker() as session:
        session.add(StarMove(user_id=PLAYER, amount=-400, kind="spin", ref=1))
        await session.commit()
    ok = await take(web, "wager-req-002")
    assert ok.status == 200 and (await ok.json())["amount"] == 200


async def test_client_signals_link_shared_ip_and_appear_in_payout_dossier(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await open_game(sessionmaker)
    shared = {
        "CF-Connecting-IP": "203.0.113.42",
        "User-Agent": "TelegramAndroid/11.0",
        "Accept-Language": "ru-RU",
    }
    assert (await web.get("/api/state", headers={**auth(PLAYER), **shared})).status == 200
    assert (await web.get("/api/state", headers={**auth(PLAYER + 1), **shared})).status == 200
    await give(sessionmaker, keys=1, stars=300)
    await deposit(sessionmaker, stars=50)
    await window(sessionmaker, DAYS + 1)
    resp = await web.post(
        "/api/withdraw", headers={**auth(PLAYER), **shared}, json={"request_id": "af-req-0001"}
    )
    assert resp.status == 200
    [msg] = _sent(bot, ADMIN)
    text = msg.text or ""
    assert "💳 Пополнил: ⭐ 50" in text
    assert "📱 Связи: IP 1 · устр. 1" in text
    assert "🔴 Риск:" in text and "общий IP (1 акк.)" in text and "вывод > депозита ×5" in text
    markup = msg.reply_markup
    assert isinstance(markup, InlineKeyboardMarkup)
    [payout] = await _payouts(sessionmaker)
    row = markup.inline_keyboard[0]
    assert row[0].callback_data == sent_button(payout.id)
    assert row[1].text == "🚫 Отклонить" and row[1].callback_data == reject_button(payout.id)


async def _payouts(maker: async_sessionmaker) -> list[Payout]:
    async with maker() as session:
        return list(await session.scalars(select(Payout).order_by(Payout.id)))


async def test_antifraud_migration_creates_and_drops_user_signals(tmp_path: Path) -> None:
    db = tmp_path / "af.db"
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    await asyncio.to_thread(command.upgrade, config, "zadiscorddrop")
    await asyncio.to_thread(command.upgrade, config, "zb2antifraud")
    with closing(sqlite3.connect(db)) as conn:
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert "user_signals" in tables
    await asyncio.to_thread(command.downgrade, config, "zadiscorddrop")
    with closing(sqlite3.connect(db)) as conn:
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert "user_signals" not in tables

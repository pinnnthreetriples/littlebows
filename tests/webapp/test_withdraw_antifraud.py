"""Withdrawal antifraud: deposit/wager gate, state flags, HMAC IP+device pair matching,
best-effort hourly signal logging, payout dossier resilience, and zb2antifraud migration."""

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
from shop_bot.services.games import pay_out as pay_out_mod
from shop_bot.services.games.antifraud import signal_hash
from shop_bot.services.games.pay_out import ban_button, reject_button, sent_button
from shop_bot.webapp import middleware as mw
from tests.handlers.harness import RecordingSession
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.deck_helpers import give, user_row
from tests.webapp.withdraw_helpers import DAYS, MIN, deposit, state, take, window

pytestmark = pytest.mark.usefixtures("new_game_on")


@pytest.fixture(autouse=True)
def clear_signal_cache() -> None:
    mw._SIGNAL_SEEN.clear()


def _sent(bot: Bot, chat_id: int) -> list:
    assert isinstance(bot.session, RecordingSession)
    return [
        c for c in bot.session.calls if type(c).__name__ == "SendMessage" and c.chat_id == chat_id
    ]


async def _payouts(maker: async_sessionmaker) -> list[Payout]:
    async with maker() as session:
        return list(await session.scalars(select(Payout).order_by(Payout.id)))


def test_signal_hash_uses_hmac_secret() -> None:
    assert signal_hash("203.0.113.1", "sec-a") != signal_hash("203.0.113.1", "sec-b")
    assert signal_hash("  203.0.113.1 ", "sec-a") == signal_hash("203.0.113.1", "sec-a")
    assert signal_hash("", "sec-a") == ""


async def test_zero_deposit_player_is_refused_and_state_exposes_gate(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=MIN + 50)
    await window(sessionmaker, DAYS + 1)
    wd = await state(web)
    assert (
        wd["need_deposit"] is True and wd["wager_left"] == 2 * (MIN + 50) and wd["available"] == 0
    )
    resp = await take(web)
    body = await resp.json()
    assert resp.status == 400 and body["error"] == "deposit_required"
    assert (await user_row(sessionmaker)).game_stars == MIN + 50


async def test_default_2x_wager_gate_blocks_until_required_play_volume_is_reached(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=600)
    await deposit(sessionmaker, stars=50)
    await window(sessionmaker, DAYS + 1)
    wd = await state(web)
    assert wd["need_deposit"] is False and wd["wager_left"] == 1200 and wd["available"] == 0
    resp = await take(web, "wager-req-001")
    body = await resp.json()
    assert resp.status == 400 and body["error"] == "wager_required" and "1200" in body["message"]
    async with sessionmaker() as session:
        session.add(StarMove(user_id=PLAYER, amount=-1200, kind="spin", ref=1))
        await session.commit()
    ok = await take(web, "wager-req-002")
    assert ok.status == 200 and (await ok.json())["amount"] == 600


async def test_second_withdrawal_window_requires_additional_wager(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """Two windows in a row: first 600-star payout uses up 1200 stars of wager (2×); second
    550-star payout without new play is refused with wager_required (rejected payouts do not
    count)."""
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=600)
    await deposit(sessionmaker, stars=50, wager=1200)
    await window(sessionmaker, DAYS + 1)
    assert (await take(web, "two-wd-0001")).status == 200
    # Start a second window with 550 won stars and no new spins -> blocked by cumulative wager
    await give(sessionmaker, keys=1, stars=550)
    await window(sessionmaker, DAYS + 1)
    wd = await state(web)
    assert wd["need_deposit"] is False and wd["wager_left"] == 1100 and wd["available"] == 0
    resp = await take(web, "two-wd-0002")
    body = await resp.json()
    assert resp.status == 400 and body["error"] == "wager_required" and "1100" in body["message"]
    # Rejected previous payout must not inflate required wager
    async with sessionmaker() as session:
        session.add(Payout(user_id=PLAYER, amount=999, status="rejected", request_id="two-wd-rej"))
        session.add(StarMove(user_id=PLAYER, amount=-1100, kind="spin", ref=2))
        await session.commit()
    ok = await take(web, "two-wd-0003")
    assert ok.status == 200 and (await ok.json())["amount"] == 550


async def test_pair_matching_avoids_single_ua_false_positive_and_flags_pair_and_linked_payout(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await open_game(sessionmaker)
    same_ua_diff_ip = {
        "CF-Connecting-IP": "198.51.100.99",
        "User-Agent": "TelegramAndroid/11.0",
        "Accept-Language": "ru-RU",
    }
    shared_pair = {
        "CF-Connecting-IP": "203.0.113.42",
        "User-Agent": "TelegramAndroid/11.0",
        "Accept-Language": "ru-RU",
    }
    # User PLAYER+1 shares only UA (different IP) -> should NOT flag
    assert (
        await web.get("/api/state", headers={**auth(PLAYER + 1), **same_ua_diff_ip})
    ).status == 200
    # User PLAYER+2 shares BOTH IP and UA and already has a payout -> SHOULD flag
    assert (await web.get("/api/state", headers={**auth(PLAYER + 2), **shared_pair})).status == 200
    assert (await web.get("/api/state", headers={**auth(PLAYER), **shared_pair})).status == 200
    async with sessionmaker() as session:
        session.add(Payout(user_id=PLAYER + 2, amount=150, status="sent", request_id="prev-wd-1"))
        await session.commit()
    await give(sessionmaker, keys=1, stars=700)
    await deposit(sessionmaker, stars=50, wager=1400)
    await window(sessionmaker, DAYS + 1)
    resp = await web.post(
        "/api/withdraw", headers={**auth(PLAYER), **shared_pair}, json={"request_id": "af-req-0001"}
    )
    assert resp.status == 200
    [msg] = _sent(bot, ADMIN)
    text = msg.text or ""
    assert "💳 Пополнил: ⭐ 50 · Отыграл: ⭐ 1400" in text
    assert "📱 Связи (IP+устр.): 1 · из них выводили: 1" in text
    assert "совпадение IP+устр. (1 акк.)" in text and "связанные уже выводили (1 акк.)" in text
    markup = msg.reply_markup
    assert isinstance(markup, InlineKeyboardMarkup)
    [payout] = [p for p in await _payouts(sessionmaker) if p.user_id == PLAYER]
    assert markup.inline_keyboard[0][0].callback_data == sent_button(payout.id)
    assert markup.inline_keyboard[1][0].callback_data == reject_button(payout.id)
    assert markup.inline_keyboard[1][1].callback_data == ban_button(payout.id)


async def test_dossier_failure_does_not_block_withdrawal(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def boom(*_args: object, **_kwargs: object) -> None:
        raise RuntimeError("dossier db hiccup")

    monkeypatch.setattr(pay_out_mod, "build_dossier", boom)
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=600)
    await deposit(sessionmaker, stars=50, wager=1200)
    await window(sessionmaker, DAYS + 1)
    resp = await take(web, "resilient-wd-1")
    assert resp.status == 200 and (await resp.json())["amount"] == 600
    assert len(await _payouts(sessionmaker)) == 1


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

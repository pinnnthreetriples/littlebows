"""Hardening regression tests for /api/admin/deleter*, startup load_error, and alerts."""

import asyncio
import json
import logging
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from aiogram import Bot, Dispatcher
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.settings import SettingsRepo
from shop_bot.services import secret_box, video_delete
from shop_bot.services.channel_deleter import ChannelDeleter
from shop_bot.services.channel_deleter_types import (
    ACCOUNT_KEY,
    LOAD_FAILED,
    SESSION_KEY,
    RightsStatus,
)
from shop_bot.services.channel_posts import CHANNEL_KEY
from shop_bot.webapp.keys import CHANNEL_DELETER, DELETER_AUTH
from shop_bot.webapp.server import build_app
from tests.handlers.harness import TEST_TOKEN
from tests.webapp.conftest import ADMIN, auth

HELPER = 9002


@pytest.fixture(autouse=True)
def reset_deleter_state(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ChannelDeleter, "warm", AsyncMock())
    video_delete._delete_times.clear()
    video_delete._last_alert.clear()


@pytest.fixture
def config(tmp_path: Path) -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        webapp_url="https://games.test",
        admin_ids=(ADMIN,),
        peeks_dir=tmp_path / "peeks",
        tg_api_id=12345,
        tg_api_hash="hash",
        deleter_secret_key="test-box-key",  # noqa: S106 - fake test value
    )


async def test_check_deleter_race_does_not_overwrite_reconnected_account(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        await SettingsRepo(session).set(CHANNEL_KEY, "-100111")
        await SettingsRepo(session).set(
            ACCOUNT_KEY,
            json.dumps(
                {
                    "tg_user_id": 111,
                    "last_error": "",
                    "channel_status": {"ok": True, "code": "ok", "message": "OK"},
                }
            ),
        )
        await session.commit()

    deleter = web.app[CHANNEL_DELETER]
    await deleter.set_session("old-sess")

    async def reconnect_during_check(_ch):
        await deleter.clear_session()
        await deleter.set_session("new-sess")
        async with sessionmaker() as session:
            await SettingsRepo(session).set(
                ACCOUNT_KEY,
                json.dumps(
                    {
                        "tg_user_id": 222,
                        "last_error": "",
                        "channel_status": {"ok": True, "code": "ok", "message": "FRESH"},
                    }
                ),
            )
            await session.commit()
        return RightsStatus(False, "bad_session", "STALE")

    deleter.check_rights = AsyncMock(side_effect=reconnect_during_check)
    resp = await web.post("/api/admin/deleter/check", json={}, headers=auth(ADMIN))
    assert resp.status == 200
    body = await resp.json()
    assert body["account"]["tg_user_id"] == 222
    assert body["account"]["last_error"] == ""

    async with sessionmaker() as session:
        saved = json.loads(await SettingsRepo(session).get(ACCOUNT_KEY))
    assert saved["tg_user_id"] == 222
    assert saved["last_error"] == ""
    assert saved["channel_status"]["message"] == "FRESH"


async def test_disconnect_cancellation_still_clears_db(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        await SettingsRepo(session).set(SESSION_KEY, "v1:secret")
        await SettingsRepo(session).set(ACCOUNT_KEY, '{"tg_user_id":555}')
        await session.commit()

    deleter = web.app[CHANNEL_DELETER]
    await deleter.set_session("db-sess")
    entered = asyncio.Event()

    async def slow_logout() -> None:
        entered.set()
        await asyncio.sleep(10)

    deleter.disconnect_and_logout = AsyncMock(side_effect=slow_logout)
    task = asyncio.create_task(web.app[DELETER_AUTH].disconnect(sessionmaker, deleter, ADMIN))
    await entered.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    async with sessionmaker() as session:
        assert await SettingsRepo(session).get(SESSION_KEY) == ""
        assert await SettingsRepo(session).get(ACCOUNT_KEY) == ""


async def test_startup_load_failure_exposes_load_error(
    sessionmaker: async_sessionmaker,
    config: Settings,
    bot: Bot,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(ChannelDeleter, "load_from_db", AsyncMock(side_effect=RuntimeError("boom")))
    app = build_app(config, sessionmaker, bot, dp=Dispatcher())
    async with TestClient(TestServer(app)) as web:
        state = app[CHANNEL_DELETER]
        assert state.db_load_error == LOAD_FAILED
        payload = await (await web.get("/api/admin/deleter", headers=auth(ADMIN))).json()
        assert payload["source"] == "none"
        assert payload["channel_status"] == {"ok": False, "code": "error", "message": LOAD_FAILED}


async def test_mass_delete_alert_retries_after_send_failure(config: Settings) -> None:
    bot = AsyncMock()
    bot.send_message = AsyncMock(side_effect=[RuntimeError("net"), None])
    cfg = config.model_copy(update={"admin_ids": (ADMIN,)})
    for _ in range(11):
        await video_delete._maybe_alert_mass_delete(bot, cfg, HELPER)
    assert bot.send_message.await_count == 1
    assert HELPER not in video_delete._last_alert

    await video_delete._maybe_alert_mass_delete(bot, cfg, HELPER)
    assert bot.send_message.await_count == 2
    assert HELPER in video_delete._last_alert


async def test_load_from_db_warns_on_api_hash_fallback(
    sessionmaker: async_sessionmaker, caplog: pytest.LogCaptureFixture
) -> None:
    cfg = Settings(
        bot_token=TEST_TOKEN,
        tg_api_id=12345,
        tg_api_hash="fallback-hash",
    )
    token = secret_box.encrypt("db-sess", secret_box.derive_key(cfg))
    async with sessionmaker() as session:
        await SettingsRepo(session).set(SESSION_KEY, token)
        await session.commit()

    caplog.set_level(logging.WARNING)
    deleter = ChannelDeleter(cfg)
    await deleter.load_from_db(sessionmaker)
    assert deleter.source == "db"
    assert "DELETER_SECRET_KEY unset" in caplog.text

"""An error of the Mini App API reaches Sentry with nothing of the player's but the anonymous ID."""

import json

import pytest
import sentry_sdk
from aiogram import Bot
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.anon import anon_id
from shop_bot.config import Settings
from shop_bot.webapp import api
from shop_bot.webapp.server import build_app
from tests.handlers.harness import TEST_TOKEN
from tests.sentry_capture import SALT, Capture
from tests.webapp.conftest import auth

# a real Telegram ID has 9–10 digits (shop_bot/sentry.py masks numbers of 5 and more)
PLAYER = 6123456789


async def test_an_api_error_carries_no_sign_in_no_query_no_id(
    sessionmaker: async_sessionmaker,
    bot: Bot,
    sentry_events: Capture,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def broken(*_args: object, **_kwargs: object) -> None:
        raise RuntimeError(f"state of {PLAYER} is broken")

    monkeypatch.setattr(api, "state", broken)
    config = Settings(bot_token=TEST_TOKEN, webapp_url="https://games.test", analytics_salt=SALT)
    async with TestClient(TestServer(build_app(config, sessionmaker, bot))) as web:
        answer = await web.get(f"/api/state?user={PLAYER}&name=anna", headers=auth(PLAYER))
        assert answer.status == 500
    sentry_sdk.flush()
    [event] = sentry_events.events
    for frame in event["exception"]["values"][0]["stacktrace"]["frames"]:
        for key in ("pre_context", "context_line", "post_context"):
            frame.pop(key, None)  # the code around each line: here, this test's own source
    text = json.dumps(event)
    assert str(PLAYER) not in text and "anna" not in text.lower() and "Анна" not in text
    assert "tma " not in text and "auth_date" not in text and "hash=" not in text
    assert event["user"] == {"id": anon_id(SALT, PLAYER)}
    assert event["request"]["url"].endswith("/api/state")
    assert "query_string" not in event["request"]
    shown = {k: v for k, v in event["request"].get("headers", {}).items() if v != "[Filtered]"}
    assert set(shown) <= {"Content-Type"}  # every other header's value replaced
    assert "env" not in event["request"]
    assert event["logentry"]["message"] == "Mini App request %s %s failed"

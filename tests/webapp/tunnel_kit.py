"""What the tests of POST /report share (test_tunnel.py, test_game_report.py): envelopes, a fake Sentry, the app."""

import json
from collections.abc import AsyncIterator
from typing import Any

import pytest
from aiogram import Bot
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from pydantic import SecretStr
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.webapp import tunnel
from shop_bot.webapp.server import build_app
from tests.handlers.harness import TEST_TOKEN

SALT = SecretStr("salt-of-the-tunnel-tests")
PAGE = "https://games.test/next/?lang=ru#tgWebAppData=user%3D%7B%22id%22%3A7001%2C%22username%22%3A%22anna%22%7D"


def envelope(dsn: str = tunnel.PLACEHOLDER, item_type: str = "event", **event: Any) -> bytes:
    body = {
        "event_id": "a" * 32,
        "exception": {"values": [{"type": "TypeError", "value": "x is undefined"}]},
        "request": {"url": PAGE, "headers": {"User-Agent": "Telegram-Android/11", "Referer": PAGE}},
        "breadcrumbs": [{"message": f"navigation to {PAGE}"}],
        "user": {"ip_address": "{{auto}}"},
        **event,
    }
    payload = json.dumps(body).encode()
    header = json.dumps(
        {"event_id": "a" * 32, "dsn": dsn, "sdk": {"name": "sentry.javascript.browser"}}
    )
    item = json.dumps({"type": item_type, "length": len(payload)})
    return f"{header}\n{item}\n".encode() + payload + b"\n"


def bug(n: int) -> dict[str, Any]:
    return {"values": [{"type": "TypeError", "value": f"bug number {n}"}]}


class FakeSentry:
    def __init__(self) -> None:
        self.received: list[tuple[str, bytes]] = []
        self.status = 200
        self.headers: dict[str, str] = {}

    async def handle(self, request: web.Request) -> web.Response:
        self.received.append((request.path, await request.read()))
        return web.json_response({"id": "a" * 32}, status=self.status, headers=self.headers)


@pytest.fixture
async def sentry_server() -> AsyncIterator[tuple[FakeSentry, str]]:
    fake = FakeSentry()
    app = web.Application()
    app.router.add_post("/api/{project}/envelope/", fake.handle)
    async with TestServer(app) as server:
        yield fake, f"http://gamekey@127.0.0.1:{server.port}/77"


async def client(maker: async_sessionmaker, bot: Bot, dsn: str) -> TestClient:
    config = Settings(
        bot_token=TEST_TOKEN,
        webapp_url="https://games.test",
        sentry_game_dsn=dsn,
        analytics_salt=SALT,
    )
    return TestClient(TestServer(build_app(config, maker, bot)))

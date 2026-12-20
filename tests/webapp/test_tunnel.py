"""POST /report (webapp/tunnel.py): the game's error reports reach the game's Sentry project and nothing else."""

import json
import socket
from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any

import pytest
from aiogram import Bot
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from pydantic import SecretStr
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.anon import anon_id
from shop_bot.config import Settings
from shop_bot.webapp import tunnel
from shop_bot.webapp.server import build_app
from tests.handlers.harness import TEST_TOKEN
from tests.webapp.conftest import PLAYER, auth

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


async def test_off_without_the_games_dsn(sessionmaker: async_sessionmaker, bot: Bot) -> None:
    async with await client(sessionmaker, bot, "") as web_:
        assert (await web_.post("/report", data=envelope())).status == 404


async def test_a_report_reaches_the_games_project_cleaned(
    sessionmaker: async_sessionmaker, bot: Bot, sentry_server: tuple[FakeSentry, str]
) -> None:
    fake, dsn = sentry_server
    async with await client(sessionmaker, bot, dsn) as web_:
        answer = await web_.post("/report", data=envelope(), headers=auth(PLAYER))
        assert answer.status == 200
        assert answer.headers["Cache-Control"] == "no-store"
    [(path, body)] = fake.received
    assert path == "/api/77/envelope/"
    header, items = tunnel.parse(body)
    assert header["dsn"] == dsn
    [(item, payload)] = items
    assert item == {"type": "event", "length": len(payload)}
    event = json.loads(payload)
    assert event["request"] == {
        "url": "https://games.test/next/",
        "headers": {"User-Agent": "Telegram-Android/11"},
    }
    assert "breadcrumbs" not in event
    assert event["user"] == {"id": anon_id(SALT, PLAYER)}
    assert "anna" not in body.decode() and "7001" not in body.decode()
    assert event["exception"]["values"][0]["value"] == "x is undefined"


async def test_without_a_sign_in_the_report_has_no_user(
    sessionmaker: async_sessionmaker, bot: Bot, sentry_server: tuple[FakeSentry, str]
) -> None:
    fake, dsn = sentry_server
    async with await client(sessionmaker, bot, dsn) as web_:
        assert (await web_.post("/report", data=envelope(dsn=dsn))).status == 200
    event = json.loads(tunnel.parse(fake.received[0][1])[1][0][1])
    assert "user" not in event


@pytest.mark.parametrize(
    ("body", "status"),
    [
        (envelope(dsn="https://other@o9.ingest.sentry.io/5"), 403),
        (envelope(dsn=""), 403),
        (envelope(item_type="replay_event"), 400),
        (envelope(item_type="attachment"), 400),
        (b"not json\n", 400),
        (b'{"dsn": "https://game@report.invalid/1"}\n', 400),
        (envelope() + b'{"type":"event","length":99999}\n{}', 400),
        (b"x" * (tunnel.MAX_BYTES + 1), 413),
        (b"[" * 5000 + b"\n", 400),
    ],
    ids=[
        "other-dsn",
        "no-dsn",
        "replay",
        "attachment",
        "not-json",
        "no-items",
        "bad-length",
        "too-big",
        "deep-json",
    ],
)
async def test_anything_else_is_refused_and_never_sent(
    sessionmaker: async_sessionmaker,
    bot: Bot,
    sentry_server: tuple[FakeSentry, str],
    body: bytes,
    status: int,
) -> None:
    fake, dsn = sentry_server
    async with await client(sessionmaker, bot, dsn) as web_:
        assert (await web_.post("/report", data=body)).status == status
    assert fake.received == []


async def test_sentrys_rate_limit_reaches_the_page(
    sessionmaker: async_sessionmaker, bot: Bot, sentry_server: tuple[FakeSentry, str]
) -> None:
    fake, dsn = sentry_server
    fake.status, fake.headers = 429, {"Retry-After": "30", "X-Sentry-Rate-Limits": "30:error"}
    async with await client(sessionmaker, bot, dsn) as web_:
        answer = await web_.post("/report", data=envelope())
    assert answer.status == 429
    assert answer.headers["Retry-After"] == "30"
    assert answer.headers["X-Sentry-Rate-Limits"] == "30:error"


async def test_one_address_sends_at_most_its_share_a_minute(
    sessionmaker: async_sessionmaker, bot: Bot, sentry_server: tuple[FakeSentry, str]
) -> None:
    fake, dsn = sentry_server
    async with await client(sessionmaker, bot, dsn) as web_:
        one = {"CF-Connecting-IP": "203.0.113.5"}
        codes = [
            (await web_.post("/report", data=envelope(exception=bug(n)), headers=one)).status
            for n in range(21)
        ]
        other = await web_.post(
            "/report", data=envelope(), headers={"CF-Connecting-IP": "203.0.113.6"}
        )
    assert codes == [200] * 20 + [429]
    assert other.status == 200
    assert len(fake.received) == 21


async def test_sentry_unreachable_is_a_bad_gateway(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    with socket.socket() as free:  # a port nothing listens on: bound, then let go
        free.bind(("127.0.0.1", 0))
        port = free.getsockname()[1]
    async with await client(sessionmaker, bot, f"http://k@127.0.0.1:{port}/1") as web_:
        assert (await web_.post("/report", data=envelope())).status == 502


def test_limits_reset_every_minute_and_cap_the_total() -> None:
    limits = tunnel.Limits()
    assert all(limits.admit(f"10.0.0.{n % 250}", 60.0) for n in range(tunnel.IN_ALL))
    assert not limits.admit("10.9.9.9", 61.0)
    assert limits.admit("10.9.9.9", 120.0)


def test_items_without_a_length_end_at_the_newline() -> None:
    body = b'{"dsn":"x"}\n{"type":"client_report"}\n{"a":1}\n{"type":"event","length":2}\n{}\n'
    header, items = tunnel.parse(body)
    assert header == {"dsn": "x"}
    assert items == [
        ({"type": "client_report"}, b'{"a":1}'),
        ({"type": "event", "length": 2}, b"{}"),
    ]
    assert tunnel.parse(tunnel.serialize(header, items))[1][1][1] == b"{}"


async def test_a_page_of_another_site_is_refused(
    sessionmaker: async_sessionmaker, bot: Bot, sentry_server: tuple[FakeSentry, str]
) -> None:
    fake, dsn = sentry_server
    async with await client(sessionmaker, bot, dsn) as web_:
        other = await web_.post(
            "/report", data=envelope(), headers={"Origin": "https://evil.example"}
        )
        own = await web_.post("/report", data=envelope(), headers={"Origin": "https://games.test"})
    assert (other.status, own.status) == (403, 200)
    assert len(fake.received) == 1


async def test_the_release_is_always_the_servers(
    sessionmaker: async_sessionmaker,
    bot: Bot,
    sentry_server: tuple[FakeSentry, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake, dsn = sentry_server
    monkeypatch.setattr(tunnel.sentry, "release", lambda: "f" * 40)
    async with await client(sessionmaker, bot, dsn) as web_:
        await web_.post("/report", data=envelope(release="attacker <script>"))
    event = json.loads(tunnel.parse(fake.received[0][1])[1][0][1])
    assert event["release"] == "f" * 40


async def test_the_same_game_error_goes_out_ten_times_an_hour(
    sessionmaker: async_sessionmaker, bot: Bot, sentry_server: tuple[FakeSentry, str]
) -> None:
    fake, dsn = sentry_server
    async with await client(sessionmaker, bot, dsn) as web_:
        codes = [
            (
                await web_.post(
                    "/report", data=envelope(), headers={"CF-Connecting-IP": f"198.51.100.{n}"}
                )
            ).status
            for n in range(12)
        ]
    assert codes == [200] * 12  # the page hears «taken» either way
    assert len(fake.received) == 10


def test_all_game_events_are_capped_per_hour() -> None:
    limits = tunnel.Limits()
    events = [{"exception": {"values": [{"type": "E", "value": f"bug {n}"}]}} for n in range(250)]
    admitted = sum(limits.admit_event(event, 100.0) for event in events)
    assert admitted == tunnel.GAME_EVENTS_PER_HOUR


def test_cloudflares_address_header_counts_only_behind_the_tunnel() -> None:
    header = {"CF-Connecting-IP": "203.0.113.9"}
    behind = SimpleNamespace(remote="127.0.0.1", headers=header)
    direct = SimpleNamespace(remote="198.51.100.4", headers=header)
    assert tunnel._address(behind) == "203.0.113.9"  # type: ignore[arg-type]
    assert tunnel._address(direct) == "198.51.100.4"  # type: ignore[arg-type]


async def test_an_envelope_left_without_events_is_taken_and_not_sent(
    sessionmaker: async_sessionmaker, bot: Bot, sentry_server: tuple[FakeSentry, str]
) -> None:
    fake, dsn = sentry_server
    async with await client(sessionmaker, bot, dsn) as web_:
        answer = await web_.post("/report", data=envelope(item_type="client_report"))
    assert answer.status == 200
    assert fake.received == []

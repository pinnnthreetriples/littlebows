"""What a game's report says once the server cleaned it (webapp/game_report.py): the served build's release, our own
scripts' names kept for the source maps, nothing of the page's data, any shape of JSON answered."""

import json
from types import SimpleNamespace
from typing import Any

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.webapp import game_report, tunnel
from shop_bot.webapp.next_game import ENTRY, page_files
from tests.webapp.tunnel_kit import PAGE, FakeSentry, client, envelope, sentry_server

__all__ = ["sentry_server"]  # the fixture, used by name


async def test_the_release_is_the_served_build(
    sessionmaker: async_sessionmaker, bot: Bot, sentry_server: tuple[FakeSentry, str]
) -> None:
    """game@<hash of the served main script>: the name the source maps are uploaded under."""
    fake, dsn = sentry_server
    main = ENTRY.search(page_files().html)
    assert main is not None
    async with await client(sessionmaker, bot, dsn) as web_:
        await web_.post("/report", data=envelope(release="attacker <script>"))
    event = json.loads(tunnel.parse(fake.received[0][1])[1][0][1])
    assert event["release"] == "game@" + main.group(1).removeprefix("main-").removesuffix(".js")


def test_the_served_scripts_are_known() -> None:
    assert any(path.startswith("/next/assets/main-") for path in game_report.own_scripts())
    assert any(path.startswith("/next/owner/") for path in game_report.own_scripts())


def test_no_release_without_a_main_script(monkeypatch: pytest.MonkeyPatch) -> None:
    game_report.game_release.cache_clear()
    monkeypatch.setattr(game_report, "page_files", lambda: SimpleNamespace(html="<html></html>"))
    try:
        assert game_report.game_release() is None
    finally:
        game_report.game_release.cache_clear()


def frame(address: str) -> dict[str, Any]:
    return {"abs_path": address, "filename": address, "function": "spin", "lineno": 1, "colno": 2}


async def test_the_stack_keeps_our_scripts_names_and_drops_the_pages_data(
    sessionmaker: async_sessionmaker,
    bot: Bot,
    sentry_server: tuple[FakeSentry, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Sentry finds a source map by the script's name, digits and all (only the served build's scripts: a name the
    page makes up is masked); the page's own address loses its #fragment."""
    fake, dsn = sentry_server
    served = "/next/assets/main-12345678.js"
    ours = "https://games.test" + served
    monkeypatch.setattr(game_report, "own_scripts", lambda: frozenset({served}))
    frames = [
        frame(ours + "?v=1"),
        frame(PAGE),
        frame("https://games.test/next/assets/anna-7001234.js"),
        frame("http://[::1"),
    ]
    exception = {"values": [{"type": "TypeError", "value": "x", "stacktrace": {"frames": frames}}]}
    async with await client(sessionmaker, bot, dsn) as web_:
        assert (await web_.post("/report", data=envelope(exception=exception))).status == 200
    sent = json.loads(tunnel.parse(fake.received[0][1])[1][0][1])
    paths = [f["abs_path"] for f in sent["exception"]["values"][0]["stacktrace"]["frames"]]
    assert paths[0] == ours
    assert paths[1] == "https://games.test/next/"
    assert "7001234" not in paths[2]
    assert paths[3] == ""
    assert "tgWebAppData" not in json.dumps(sent)


@pytest.mark.parametrize(
    "shape",
    [
        {"exception": "x"},
        {"exception": [1]},
        {"logentry": "x"},
        {"exception": {"values": 5}},
        {"exception": {"values": {"a": 1}}},
        {"exception": {"values": [{"stacktrace": "x"}]}},
        {"exception": {"values": [{"stacktrace": {"frames": 5}}]}},
        {"exception": {"values": [{"stacktrace": {"frames": [1, None]}}]}},
    ],
    ids=[
        "text",
        "list",
        "logentry-text",
        "values-int",
        "values-dict",
        "trace-text",
        "frames-int",
        "frames-junk",
    ],
)
async def test_any_shape_of_an_event_is_answered_not_crashed_on(
    sessionmaker: async_sessionmaker,
    bot: Bot,
    sentry_server: tuple[FakeSentry, str],
    shape: dict[str, Any],
) -> None:
    _, dsn = sentry_server
    async with await client(sessionmaker, bot, dsn) as web_:
        assert (await web_.post("/report", data=envelope(**shape))).status == 200


async def test_only_error_events_go_out(
    sessionmaker: async_sessionmaker, bot: Bot, sentry_server: tuple[FakeSentry, str]
) -> None:
    """A transaction sent as an `event` item is dropped: errors only."""
    fake, dsn = sentry_server
    async with await client(sessionmaker, bot, dsn) as web_:
        answer = await web_.post("/report", data=envelope(type="transaction", spans=[{"op": "x"}]))
    assert (answer.status, fake.received) == (200, [])


async def test_our_scripts_host_is_masked_and_frame_variables_dropped(
    sessionmaker: async_sessionmaker,
    bot: Bot,
    sentry_server: tuple[FakeSentry, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake, dsn = sentry_server
    served = "/next/assets/main-12345678.js"
    monkeypatch.setattr(game_report, "own_scripts", lambda: frozenset({served}))
    address = "https://user:1234567@7001234567.evil" + served
    frames = [{**frame(address), "vars": {"user_id": "7001234567"}}]
    exception = {"values": [{"type": "TypeError", "value": "x", "stacktrace": {"frames": frames}}]}
    async with await client(sessionmaker, bot, dsn) as web_:
        await web_.post("/report", data=envelope(exception=exception))
    sent = json.loads(tunnel.parse(fake.received[0][1])[1][0][1])
    kept = sent["exception"]["values"][0]["stacktrace"]["frames"][0]
    assert kept["abs_path"].endswith(served)
    assert "7001234567" not in json.dumps(sent)
    assert "1234567" not in kept["abs_path"].removesuffix(served)
    assert "vars" not in kept

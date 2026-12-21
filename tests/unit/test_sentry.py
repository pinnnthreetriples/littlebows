"""Error reports (shop_bot/sentry.py): off without a DSN, and what leaves the server says nothing about the user."""

import asyncio
import json
import logging

import pytest
import sentry_sdk
from aiogram import Bot, Dispatcher
from aiogram.types import Chat, Message, Update, User
from aiohttp import web
from aiohttp.test_utils import TestServer
from pydantic import SecretStr

from shop_bot import sentry
from shop_bot.anon import anon_id
from tests.handlers.harness import TEST_TOKEN
from tests.sentry_capture import SALT, Capture, settings, switch_off

PLAYER = 987654321
TOKEN = "123456789:" + "AAsecret" * 4 + "xyz"  # fake, shaped like a bot token


def test_off_without_a_dsn() -> None:
    assert sentry.setup(settings(dsn="")) is False
    assert sentry.setup(settings(dsn="   ")) is False
    assert not sentry_sdk.is_initialized()


@pytest.mark.parametrize("dsn", ["not-a-dsn", "https://key@o1.ingest.sentry.io/abc"])
def test_a_malformed_dsn_leaves_reports_off_and_the_bot_running(
    dsn: str, caplog: pytest.LogCaptureFixture
) -> None:
    assert sentry.setup(settings(dsn=dsn)) is False
    assert not sentry_sdk.is_initialized()
    assert "SENTRY_DSN is malformed" in caplog.text


@pytest.mark.parametrize(
    ("text", "hidden"),
    [
        (f"User {PLAYER}.", str(PLAYER)),
        (f"id_{PLAYER}", str(PLAYER)),
        (f"user%3A%7B%22id%22%3A{PLAYER}%2C", str(PLAYER)),
        ("@anna_smith wrote", "anna_smith"),
        (f"https://api.telegram.org/bot{TOKEN}/getMe", "AAsecret"),
        ("[SQL: INSERT INTO users]\n[parameters: (5, 'Ivan', 'ivan_x')]\n(Background)", "Ivan"),
        ("1 validation error\n  input_value='Иван Петров', input_type=str", "Иван"),
    ],
)
def test_scrubbing_hides_ids_names_and_tokens_wherever_they_stand(text: str, hidden: str) -> None:
    assert hidden not in sentry.scrub_text(text)


def test_scrubbing_keeps_what_explains_the_error() -> None:
    text = "TypeError: x is undefined at main-B3C5Oo9D.js:1:2345 (python 3.13.1)"
    assert sentry.scrub_text(text) == text


def test_the_anonymous_id_is_stable_secret_and_absent_without_salt() -> None:
    one = anon_id(SALT, PLAYER)
    assert one == anon_id(SALT, PLAYER)
    assert one is not None and len(one) == 32 and str(PLAYER) not in one
    assert one != anon_id(SecretStr("another-long-salt"), PLAYER)
    assert anon_id(None, PLAYER) is None
    assert anon_id(SecretStr(""), PLAYER) is None
    assert anon_id(SecretStr("short"), PLAYER) is None  # could be found by trying them all


def test_release_is_the_deployed_commit_or_nothing(tmp_path, monkeypatch) -> None:
    revision = tmp_path / "REVISION"
    monkeypatch.setattr(sentry, "REVISION", revision)
    assert sentry.release() is None
    revision.write_text("$Format:%H$\n")
    assert sentry.release() is None  # a checkout: git archive did not fill it
    revision.write_text("27fe024634072533494a1d3ce80144b6e9d04c58\n")
    assert sentry.release() == "27fe024634072533494a1d3ce80144b6e9d04c58"


def test_the_placeholder_in_git_is_filled_by_git_archive() -> None:
    assert sentry.REVISION.read_text().strip() == "$Format:%H$"


def test_an_error_log_becomes_an_event_without_ids_names_or_tokens(sentry_events: Capture) -> None:
    log = logging.getLogger("shop_bot.services.broadcast")
    log.info("Started for %s", PLAYER)  # INFO: neither an event nor a breadcrumb
    try:
        raise RuntimeError(
            f"chat {PLAYER} of @anna_smith via https://api.telegram.org/bot{TOKEN}/x"
        )
    except RuntimeError as error:
        log.exception("Broadcast to %s failed: %s", PLAYER, error)
    sentry_sdk.flush()
    [event] = sentry_events.events
    text = json.dumps(event)
    assert str(PLAYER) not in text
    assert "anna_smith" not in text
    assert TOKEN not in text and "AAsecret" not in text
    assert event["logentry"]["message"] == "Broadcast to %s failed: %s"
    assert "params" not in event["logentry"]
    assert event["exception"]["values"][0]["type"] == "RuntimeError"
    assert "<number>" in event["exception"]["values"][0]["value"]
    assert event["environment"] == "test"
    assert not event.get("breadcrumbs", {}).get("values")
    assert "vars" not in json.dumps(event["exception"]["values"][0]["stacktrace"]["frames"][-1])


def test_a_user_is_only_its_anonymous_id(sentry_events: Capture) -> None:
    with sentry_sdk.isolation_scope():
        sentry.set_user(settings(), PLAYER)
        sentry_sdk.capture_message("x")
    sentry_sdk.flush()
    [event] = sentry_events.events
    assert event["user"] == {"id": anon_id(SALT, PLAYER)}


async def test_a_handler_error_is_reported_once_with_its_anonymous_user(
    sentry_events: Capture,
) -> None:
    dp = Dispatcher()
    dp.update.outer_middleware(sentry.SentryScope(settings()))

    @dp.message()
    async def broken(message: Message) -> None:
        raise ValueError("boom")

    message = Message(
        message_id=1,
        date=0,  # type: ignore[arg-type]
        chat=Chat(id=PLAYER, type="private"),
        from_user=User(id=PLAYER, is_bot=False, first_name="Анна", username="anna_smith"),
        text="hi",
    )
    bot = Bot(TEST_TOKEN)
    try:
        with pytest.raises(ValueError, match="boom") as raised:
            await dp.feed_update(bot, Update(update_id=5, message=message))
    finally:
        await bot.session.close()
    # what aiogram's Dispatcher does next, outside the middlewares: the same exception is logged
    logging.getLogger("aiogram.event").error("Cause exception", exc_info=raised.value)
    sentry_sdk.flush()
    reported = [e for e in sentry_events.events if e.get("exception")]
    assert len(reported) == 1  # the log line's copy is dropped (Sentry's dedupe)
    assert reported[0]["user"] == {"id": anon_id(SALT, PLAYER)}
    assert "anna_smith" not in json.dumps(reported[0]) and "Анна" not in json.dumps(reported[0])


def test_the_same_error_goes_out_ten_times_an_hour_at_most(sentry_events: Capture) -> None:
    log = logging.getLogger("shop_bot.services.jobs")
    for _ in range(sentry.SAME_ERROR_PER_HOUR + 5):
        log.error("Background job failed: %s", "disk full")
    log.error("Another failure")
    sentry_sdk.flush()
    messages = [e["logentry"]["message"] for e in sentry_events.events]
    assert messages.count("Background job failed: %s") == sentry.SAME_ERROR_PER_HOUR
    assert messages.count("Another failure") == 1


def test_a_dropped_polling_connection_is_a_warning_and_only_a_long_outage_a_report(
    sentry_events: Capture, caplog: pytest.LogCaptureFixture
) -> None:
    clock = [1000.0]
    hiccups = sentry.PollingHiccups(clock=lambda: clock[0])
    log = logging.getLogger("aiogram.dispatcher")
    log.addFilter(hiccups)
    try:
        for _ in range(3):  # single drops, hours apart: aiogram reconnects by itself
            log.error(sentry.POLLING_FAILED, "TelegramNetworkError", "ServerDisconnectedError")
            clock[0] += 3600
        sentry_sdk.flush()
        assert sentry_events.events == []
        drops = [r for r in caplog.records if r.msg == sentry.POLLING_FAILED]
        assert [r.levelname for r in drops] == ["WARNING"] * 3
        for _ in range(sentry.OUTAGE_AFTER):  # an outage: a failure every few seconds
            log.error(sentry.POLLING_FAILED, "TelegramNetworkError", "ServerDisconnectedError")
            clock[0] += 5
        sentry_sdk.flush()
    finally:
        log.removeFilter(hiccups)
    [event] = sentry_events.events
    assert event["logentry"]["message"] == sentry.POLLING_FAILED
    assert event["level"] == "error"


def test_setup_installs_the_polling_filter() -> None:
    log = logging.getLogger("aiogram.dispatcher")
    try:
        assert sentry.setup(settings())
        assert sentry.HICCUPS in log.filters
    finally:
        log.removeFilter(sentry.HICCUPS)
        switch_off()


def test_the_throttle_starts_over_every_hour() -> None:
    throttle = sentry.Throttle()
    event = {"logentry": {"message": "x"}}
    assert all(throttle.admit(event, 10.0) for _ in range(sentry.SAME_ERROR_PER_HOUR))
    assert not throttle.admit(event, 20.0)
    assert throttle.admit(event, sentry.HOUR_S + 1.0)


async def test_the_sdk_sends_from_its_own_thread_and_never_holds_the_event_loop(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(sentry, "THROTTLE", sentry.Throttle())
    got: list[str] = []

    async def ingest(request: web.Request) -> web.Response:
        await asyncio.sleep(0.5)  # a slow Sentry
        got.append(request.path)
        return web.json_response({})

    app = web.Application()
    app.router.add_post("/api/{project}/envelope/", ingest)
    async with TestServer(app) as server:
        dsn = f"http://key@127.0.0.1:{server.port}/42"
        assert sentry.setup(settings(dsn=dsn))
        try:
            # the fake Sentry answers on this same event loop: had the call sent here, it could not have got an
            # answer (the loop would be held); it only queued the event, and the SDK's thread sends it
            logging.getLogger("shop_bot.x").error("It broke")
            assert got == []
            await asyncio.to_thread(sentry.flush)
        finally:
            # setup() put the process-wide filter on aiogram's logger: left there, it would lower the
            # polling failures of the tests that run after this one in the same process
            logging.getLogger("aiogram.dispatcher").removeFilter(sentry.HICCUPS)
            switch_off()
    assert got == ["/api/42/envelope/"]

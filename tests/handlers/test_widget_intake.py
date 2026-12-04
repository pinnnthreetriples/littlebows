"""A `widget_query` goes through the dispatcher and ContextMiddleware, and every query gets
exactly one answer, whatever happens."""

import asyncio
from typing import Any, cast

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import TelegramMethod
from aiogram.types import User, WidgetQuery
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.main import build_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services.widgets import intake
from tests.handlers.harness import USER_ID, RecordingSession
from tests.handlers.widget_feed import answers, ban_user, feed, raw_query

UNAVAILABLE = '{"v":1,"code":"unavailable"}'
FAILED = '{"v":1,"code":"failed"}'


async def test_the_returned_string_is_the_answer_and_the_context_is_filled(dp, bot: Bot) -> None:
    seen: dict[str, Any] = {}

    async def handler(event: WidgetQuery, uow: Uow, is_admin: bool, event_from_user: User) -> str:
        seen.update(uow=uow, is_admin=is_admin, user=event_from_user, data=event.data)
        return "probe-answer"

    dp.widget_query.register(handler)
    await feed(dp, bot, raw_query())
    assert isinstance(seen["uow"], Uow)
    assert (seen["user"].id, seen["is_admin"], seen["data"]) == (USER_ID, False, "hi:1")
    assert answers(bot) == ["probe-answer"]


async def test_a_banned_user_is_refused_and_the_handler_does_not_run(
    dp, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await ban_user(sessionmaker)
    ran: list[bool] = []

    async def handler(event: WidgetQuery) -> str:
        ran.append(True)
        return "no"

    dp.widget_query.register(handler)
    await feed(dp, bot, raw_query())
    assert ran == []
    assert answers(bot) == ['{"v":1,"code":"forbidden"}']


async def test_a_failure_in_the_context_itself_is_answered_once(config, bot: Bot) -> None:
    """The database is down: ContextMiddleware raises before any handler. The answer still
    goes, once, which holds only while AnswerMiddleware wraps ContextMiddleware."""

    def broken() -> Any:
        raise RuntimeError("database is down")

    dp = build_dispatcher(config, cast(async_sessionmaker, broken))
    await feed(dp, bot, raw_query())
    assert answers(bot) == [FAILED]


async def test_a_query_nobody_handles_is_unavailable(dp, bot: Bot) -> None:
    await feed(dp, bot, raw_query())  # a client: the test handler is the admin's
    assert answers(bot) == [UNAVAILABLE]


async def test_a_handler_that_returns_nothing_is_unavailable(dp, bot: Bot) -> None:
    async def silent(event: WidgetQuery) -> None:
        return None

    dp.widget_query.register(silent)
    await feed(dp, bot, raw_query())
    assert answers(bot) == [UNAVAILABLE]


async def test_a_failing_handler_is_answered_without_its_details(
    dp, bot: Bot, caplog: pytest.LogCaptureFixture
) -> None:
    async def boom(event: WidgetQuery) -> str:
        raise RuntimeError("секрет пользователя hi:1")

    dp.widget_query.register(boom)
    await feed(dp, bot, raw_query())  # the polling loop never sees the error
    assert answers(bot) == [FAILED]
    assert "RuntimeError" in caplog.text


async def test_a_slow_handler_is_answered_before_telegram_gives_up(
    dp, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def slow(event: WidgetQuery) -> str:
        await asyncio.sleep(5)
        return "late"

    monkeypatch.setattr(intake, "ANSWER_SECONDS", 0.05)
    dp.widget_query.register(slow)
    await feed(dp, bot, raw_query())
    assert answers(bot) == [FAILED]


async def test_an_answer_over_the_limit_is_replaced_by_a_failure_code(dp, bot: Bot) -> None:
    async def wordy(event: WidgetQuery) -> str:
        return "я" * 600  # 1200 bytes

    dp.widget_query.register(wordy)
    await feed(dp, bot, raw_query())
    assert answers(bot) == [FAILED]


async def test_an_answer_at_the_limit_goes_as_it_is(dp, bot: Bot) -> None:
    async def exact(event: WidgetQuery) -> str:
        return "a" * 1024

    dp.widget_query.register(exact)
    await feed(dp, bot, raw_query())
    assert answers(bot) == ["a" * 1024]


async def test_a_query_that_is_not_a_data_one_is_refused_without_handlers(dp, bot: Bot) -> None:
    ran: list[bool] = []

    async def handler(event: WidgetQuery) -> str:
        ran.append(True)
        return "no"

    dp.widget_query.register(handler)
    raw = raw_query()
    raw["widget_query"]["type"] = {
        "type": "sign_data",
        "wallet": {"address": "a", "amount": "0"},
        "sign_data": "{}",
    }
    await feed(dp, bot, raw)
    assert ran == []
    assert answers(bot) == ['{"v":1,"code":"unsupported"}']


async def test_a_refused_answer_is_logged_and_not_raised(
    dp, bot: Bot, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    assert isinstance(bot.session, RecordingSession)

    async def refuse(b: Bot, method: TelegramMethod, timeout: int | None = None):
        raise TelegramBadRequest(method, "QUERY_ID_INVALID")

    monkeypatch.setattr(bot.session, "make_request", refuse)
    await feed(dp, bot, raw_query())
    assert "answerWidgetQuery failed" in caplog.text


async def test_polling_asks_telegram_for_widget_queries(dp) -> None:
    wanted = dp.resolve_used_update_types()
    assert "widget_query" in wanted  # the /widgettest handler is registered
    assert {"message", "callback_query"} <= set(wanted)

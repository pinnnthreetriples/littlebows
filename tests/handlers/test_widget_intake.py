"""PR 0 of the video widget: a `widget_query` update, which aiogram has no type for, still goes
through the dispatcher and ContextMiddleware, and every query is answered whatever happens."""

import asyncio
import json
import warnings
from typing import Any

import pytest
from aiogram import Bot, Dispatcher
from aiogram.types import Update, User
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import i18n
from shop_bot.services.widgets import intake
from shop_bot.services.widgets.api import AnswerWidgetQuery, EditMessageWidgetData, WidgetQuery
from shop_bot.services.widgets.intake import allowed_updates
from tests.handlers.harness import ADMIN_ID, USER_ID, RecordingSession

CHAT = {"id": USER_ID, "type": "private"}
UNAVAILABLE = '{"v":1,"code":"unavailable"}'


def raw_query(user_id: int = USER_ID, data: str = "hi:1", **extra: Any) -> dict[str, Any]:
    return {
        "update_id": 1,
        "widget_query": {
            "id": "wq1",
            "from": {"id": user_id, "is_bot": False, "first_name": "Тест", "language_code": "ru"},
            "chat": {"id": user_id, "type": "private"},
            "message_id": 77,
            "chat_instance": "ci",
            "type": {"type": "data"},
            "data": data,
            **extra,
        },
    }


async def feed(dp: Dispatcher, bot: Bot, raw: dict[str, Any]) -> Any:
    return await dp.feed_update(bot, Update.model_validate(raw, context={"bot": bot}))


def calls(bot: Bot, kind: type) -> list[Any]:
    assert isinstance(bot.session, RecordingSession)
    return [c for c in bot.session.calls if isinstance(c, kind)]


async def known_user(sessionmaker: async_sessionmaker, lang: str | None, banned: bool = False):
    async with sessionmaker() as session:
        uow = Uow(session)
        user, _ = await uow.users.touch(USER_ID, "tester", "Тест", None)
        user.lang, user.banned = lang, banned
        await uow.commit()


def probe(seen: dict[str, Any]):
    async def handler(event: WidgetQuery, uow: Uow, is_admin: bool, event_from_user: User) -> str:
        seen.update(uow=uow, is_admin=is_admin, user=event_from_user, lang=i18n.current())
        seen["event"] = event
        return "probe-answer"

    return handler


async def test_a_query_goes_through_the_dispatcher_and_the_context_middleware(
    dp, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await known_user(sessionmaker, "en")
    seen: dict[str, Any] = {}
    dp.widget_query.register(probe(seen))
    await feed(dp, bot, raw_query())
    assert isinstance(seen["uow"], Uow)
    assert seen["user"].id == USER_ID
    assert seen["is_admin"] is False
    assert seen["lang"] == "en"  # the language of the user's record, as for a message
    assert seen["event"].data == "hi:1"
    assert seen["event"].type.type == "data"
    (answer,) = calls(bot, AnswerWidgetQuery)
    assert (answer.widget_query_id, answer.data) == ("wq1", "probe-answer")


async def test_the_language_of_an_unknown_user_comes_from_the_telegram_app(dp, bot: Bot) -> None:
    seen: dict[str, Any] = {}
    dp.widget_query.register(probe(seen))
    await feed(dp, bot, raw_query())
    assert seen["lang"] == "ru"


async def test_a_banned_user_is_refused_and_the_handler_does_not_run(
    dp, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await known_user(sessionmaker, "ru", banned=True)
    seen: dict[str, Any] = {}
    dp.widget_query.register(probe(seen))
    await feed(dp, bot, raw_query())
    assert seen == {}
    (answer,) = calls(bot, AnswerWidgetQuery)
    assert answer.data == '{"v":1,"code":"forbidden"}'


async def test_a_failing_handler_still_gets_an_answer(dp, bot: Bot) -> None:
    async def boom(event: WidgetQuery) -> str:
        raise RuntimeError("сломалось")

    dp.widget_query.register(boom)
    await feed(dp, bot, raw_query())  # the polling loop never sees the error
    (answer,) = calls(bot, AnswerWidgetQuery)
    assert answer.data == UNAVAILABLE


async def test_a_slow_handler_is_answered_before_telegram_gives_up(
    dp, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def slow(event: WidgetQuery) -> str:
        await asyncio.sleep(5)
        return "late"

    monkeypatch.setattr(intake, "ANSWER_SECONDS", 0.05)
    dp.widget_query.register(slow)
    await feed(dp, bot, raw_query())
    assert [a.data for a in calls(bot, AnswerWidgetQuery)] == [UNAVAILABLE]


async def test_a_query_nobody_handles_is_answered(dp, bot: Bot) -> None:
    await feed(dp, bot, raw_query())  # the user is no admin: the test handler is not theirs
    assert [a.data for a in calls(bot, AnswerWidgetQuery)] == [UNAVAILABLE]


async def test_a_handler_that_answers_itself_does_not_answer_twice(dp, bot: Bot) -> None:
    async def own(event: WidgetQuery) -> str:
        await event.answer("first")
        return "second"

    dp.widget_query.register(own)
    await feed(dp, bot, raw_query())
    assert [a.data for a in calls(bot, AnswerWidgetQuery)] == ["first"]


async def test_an_answer_over_the_limit_is_replaced_by_a_failure_code(dp, bot: Bot) -> None:
    async def wordy(event: WidgetQuery) -> str:
        return "я" * 600  # 1200 bytes

    dp.widget_query.register(wordy)
    await feed(dp, bot, raw_query())
    (answer,) = calls(bot, AnswerWidgetQuery)
    assert answer.data == '{"v":1,"code":"failed"}'


async def test_a_query_that_does_not_parse_is_answered_when_it_has_an_id(dp, bot: Bot) -> None:
    raw = raw_query()
    del raw["widget_query"]["from"]
    await feed(dp, bot, raw)
    (answer,) = calls(bot, AnswerWidgetQuery)
    assert (answer.widget_query_id, answer.data) == ("wq1", '{"v":1,"code":"invalid"}')


async def test_a_query_without_a_type_is_a_data_query(dp, bot: Bot) -> None:
    seen: dict[str, Any] = {}
    dp.widget_query.register(probe(seen))
    raw = raw_query()
    del raw["widget_query"]["type"]  # the docs' example of a plain tap has none
    await feed(dp, bot, raw)
    assert seen["event"].type.type == "data"
    assert [a.data for a in calls(bot, AnswerWidgetQuery)] == ["probe-answer"]


async def test_the_log_names_the_fields_that_did_not_parse(
    dp, bot: Bot, caplog: pytest.LogCaptureFixture
) -> None:
    raw = raw_query()
    del raw["widget_query"]["from"]
    await feed(dp, bot, raw)
    assert "fields: from" in caplog.text


async def test_a_query_without_even_an_id_changes_nothing(dp, bot: Bot) -> None:
    await feed(dp, bot, {"update_id": 1, "widget_query": {"junk": 1}})
    assert calls(bot, AnswerWidgetQuery) == []


async def test_an_unknown_update_type_still_does_not_break_polling(dp, bot: Bot) -> None:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)  # aiogram warns about the new type
        await feed(dp, bot, {"update_id": 2, "future_query": {"id": "x"}})
    assert isinstance(bot.session, RecordingSession)
    assert bot.session.calls == []


async def test_the_admin_test_widget_answers_and_has_the_bot_change_its_data(dp, bot: Bot) -> None:
    await feed(dp, bot, raw_query(user_id=ADMIN_ID, data="ed:3"))
    assert isinstance(bot.session, RecordingSession)
    kinds = [type(c) for c in bot.session.calls]
    assert kinds == [AnswerWidgetQuery, EditMessageWidgetData]  # answered first
    answer, edit = bot.session.calls
    assert isinstance(answer, AnswerWidgetQuery) and answer.data == "привет, получил ed:3"
    assert isinstance(edit, EditMessageWidgetData)
    assert (edit.chat_id, edit.message_id) == (ADMIN_ID, 77)
    assert json.loads(edit.chat_data or "") == {"n": 3}


async def test_polling_asks_telegram_for_widget_queries(dp) -> None:
    wanted = allowed_updates(dp)
    assert "widget_query" in wanted
    assert set(dp.resolve_used_update_types()) <= set(wanted)
    assert {"message", "callback_query"} <= set(wanted)


def test_aiogram_still_has_no_widget_support_of_its_own() -> None:
    """When aiogram learns widgets, this fails: move to its types and drop the interception."""
    assert "widget_query" not in Update.model_fields

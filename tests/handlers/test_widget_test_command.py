"""`/widgettest`: the test widget goes to admins only, with the right parameters."""

import json

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import CreateInvoiceLink, EditMessageWidgetData, SendWidget, TelegramMethod

from shop_bot.services import commands
from shop_bot.services.widgets import hello
from tests.handlers.harness import ADMIN_ID, Chatter, RecordingSession
from tests.handlers.widget_feed import answers, calls, feed, raw_query


def sent(bot: Bot) -> list[SendWidget]:
    return calls(bot, SendWidget)


async def test_an_admin_gets_the_hello_widget_with_a_caption(admin: Chatter, bot: Bot) -> None:
    await admin.say("/widgettest")
    (widget,) = sent(bot)
    assert widget.chat_id == admin.user_id
    assert widget.html == hello.HELLO_HTML
    assert widget.allow_queries is True  # without it the widget cannot send requests
    assert widget.caption == hello.CAPTION
    assert json.loads(widget.chat_data or "") == {"n": 0}


async def test_the_widget_can_be_sent_without_a_caption(admin: Chatter, bot: Bot) -> None:
    await admin.say("/widgettest nocaption")
    (widget,) = sent(bot)
    assert widget.caption is None


async def test_the_probe_widget_is_a_page_of_its_own(admin: Chatter, bot: Bot) -> None:
    await admin.say("/widgettest probe")
    (widget,) = sent(bot)
    assert widget.html == hello.PROBE_HTML


async def test_the_invoice_variant_puts_the_payment_link_into_the_widget_data(
    admin: Chatter, bot: Bot
) -> None:
    await admin.say("/widgettest invoice")
    (widget,) = sent(bot)
    assert json.loads(widget.chat_data or "")["u"].startswith("https://t.me/$")
    (link,) = calls(bot, CreateInvoiceLink)
    assert link.currency == "XTR"  # a Stars invoice, not money


async def test_a_wrong_argument_shows_the_usage_and_sends_nothing(admin: Chatter, bot: Bot) -> None:
    await admin.say("/widgettest что-то")
    assert sent(bot) == []
    assert "/widgettest probe" in admin.text()


async def test_a_refusal_of_telegram_is_shown_to_the_admin(
    admin: Chatter, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert isinstance(bot.session, RecordingSession)
    make_request = bot.session.make_request

    async def refuse(b: Bot, method: TelegramMethod, timeout: int | None = None):
        if isinstance(method, SendWidget):
            raise TelegramBadRequest(method, "INPUT_MEDIA_WIDGET_TOO_LARGE")
        return await make_request(b, method, timeout)

    monkeypatch.setattr(bot.session, "make_request", refuse)
    await admin.say("/widgettest")
    assert "INPUT_MEDIA_WIDGET_TOO_LARGE" in admin.text()


async def test_a_client_gets_no_widget(client: Chatter, bot: Bot) -> None:
    await client.say("/widgettest")
    assert sent(bot) == []


def test_the_command_is_in_no_menu_of_commands() -> None:
    listed = {c.command for c in [*commands.CLIENT_COMMANDS, *commands.ADMIN_COMMANDS]}
    assert "widgettest" not in listed


async def test_an_admin_query_is_answered_and_a_client_query_is_not_handled(dp, bot: Bot) -> None:
    await feed(dp, bot, raw_query(user_id=ADMIN_ID, data="hi:1"))
    await feed(dp, bot, raw_query())
    assert answers(bot) == ["привет, получил hi:1", '{"v":1,"code":"unavailable"}']


async def test_an_admin_query_of_another_widget_is_not_the_test_widgets(dp, bot: Bot) -> None:
    await feed(dp, bot, raw_query(user_id=ADMIN_ID, data="p:d7"))
    assert answers(bot) == ['{"v":1,"code":"unavailable"}']


async def test_an_ed_query_also_has_the_bot_change_the_widget_data(dp, bot: Bot) -> None:
    await feed(dp, bot, raw_query(user_id=ADMIN_ID, data="ed:3"))
    assert answers(bot) == ["привет, получил ed:3"]
    (edit,) = calls(bot, EditMessageWidgetData)
    assert (edit.chat_id, edit.message_id) == (ADMIN_ID, 77)
    assert json.loads(edit.chat_data or "") == {"n": 3}


def test_the_chat_data_fits_its_limit() -> None:
    assert len(hello.chat_data(999999, "https://t.me/$" + "x" * 200).encode()) <= 1024
    assert hello.counter_of("ed:12") == 12
    assert hello.counter_of("ed:" + "9" * 20) == 0
    assert hello.counter_of("ed:abc") == 0
    assert hello.counter_of("ed:²") == 0  # a «digit» int() does not take

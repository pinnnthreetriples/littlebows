"""`/widgettest`: the PR 0 prototype widget goes to admins only, and fits Telegram's limits."""

import json
import zlib

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import CreateInvoiceLink, TelegramMethod

from shop_bot.services import commands
from shop_bot.services.widgets import hello
from shop_bot.services.widgets.api import SendWidget
from tests.handlers.harness import Chatter, RecordingSession


def sent(bot: Bot) -> list[SendWidget]:
    assert isinstance(bot.session, RecordingSession)
    return [c for c in bot.session.calls if isinstance(c, SendWidget)]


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
    assert isinstance(bot.session, RecordingSession)
    (link,) = [c for c in bot.session.calls if isinstance(c, CreateInvoiceLink)]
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


@pytest.mark.parametrize("page", [hello.HELLO_HTML, hello.PROBE_HTML], ids=["hello", "probe"])
def test_the_pages_fit_the_limits_of_sendwidget(page: str) -> None:
    assert 1 <= len(page.encode()) <= 32768
    assert len(zlib.compress(page.encode(), 9)) <= 4096
    assert "\x00" not in page  # INPUT_MEDIA_WIDGET_HTML_INVALID


def test_the_chat_data_fits_its_limit() -> None:
    assert len(hello.chat_data(999999, "https://t.me/$" + "x" * 200).encode()) <= 1024
    assert hello.counter_of("ed:12") == 12
    assert hello.counter_of("ed:abc") == 0
    assert hello.counter_of("ed:²") == 0  # a «digit» int() does not take

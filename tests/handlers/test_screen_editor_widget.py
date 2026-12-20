import json

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import CreateInvoiceLink, SendWidget, TelegramMethod

from shop_bot.services.widgets import hello
from tests.handlers.harness import ADMIN_ID, Chatter, RecordingSession
from tests.handlers.widget_feed import answers, calls, feed, raw_query


def _refuse(bot: Bot, monkeypatch: pytest.MonkeyPatch, kind: type) -> None:
    assert isinstance(bot.session, RecordingSession)
    make_request = bot.session.make_request

    async def refuse(b: Bot, method: TelegramMethod, timeout: int | None = None):
        if isinstance(method, kind):
            raise TelegramBadRequest(method, "refused")
        return await make_request(b, method, timeout)

    monkeypatch.setattr(bot.session, "make_request", refuse)


async def test_widget_goes_without_a_link_when_the_invoice_is_refused(
    admin: Chatter, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    _refuse(bot, monkeypatch, CreateInvoiceLink)
    await admin.say("/widgettest invoice")
    (widget,) = calls(bot, SendWidget)
    assert json.loads(widget.chat_data or "") == {"n": 0}


async def test_a_refused_widget_data_edit_still_answers_the_query(
    dp, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    from aiogram.methods import EditMessageWidgetData

    _refuse(bot, monkeypatch, EditMessageWidgetData)
    await feed(dp, bot, raw_query(user_id=ADMIN_ID, data="ed:4"))
    assert answers(bot) == [hello.reply_to("ed:4")]

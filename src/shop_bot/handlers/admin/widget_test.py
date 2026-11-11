"""`/widgettest`: sends the PR 0 prototype widget to the admin who asked. Not in any command menu."""

import logging

from aiogram import Bot, F
from aiogram.exceptions import TelegramAPIError
from aiogram.filters import Command, CommandObject
from aiogram.types import LabeledPrice, Message

from shop_bot.handlers.admin import common
from shop_bot.services.widgets import hello
from shop_bot.services.widgets.api import EditMessageWidgetData, SendWidget, WidgetQuery
from shop_bot.services.widgets.intake import WidgetRouter

logger = logging.getLogger(__name__)
USAGE = (
    "/widgettest — виджет «привет»\n"
    "/widgettest nocaption — он же без подписи\n"
    "/widgettest probe — проба svg, анимаций, mask-image, conic-gradient\n"
    "/widgettest invoice — «привет» со ссылкой на счёт в 1 ⭐ (только тестовый бот)"
)


async def on_widgettest(message: Message, command: CommandObject, bot: Bot) -> None:
    args = (command.args or "").split()
    if args and args[0] not in {"nocaption", "probe", "invoice"}:
        await message.answer(USAGE)
        return
    link = await _invoice_link(bot) if args == ["invoice"] else None
    page = hello.PROBE_HTML if args == ["probe"] else hello.HELLO_HTML
    widget = SendWidget(
        chat_id=message.chat.id,
        html=page,
        chat_data=hello.chat_data(0, link),
        caption=None if args == ["nocaption"] else hello.CAPTION,
        allow_queries=True,
    )
    try:
        await bot(widget)
    except TelegramAPIError as error:
        logger.warning("sendWidget refused: %s", error)
        await message.answer(f"sendWidget отклонён: {error}")


async def _invoice_link(bot: Bot) -> str | None:
    try:
        return await bot.create_invoice_link(
            title="Тест виджета",
            description="Проверка openLink из виджета, оплачивать не нужно",
            payload="widgettest",
            currency="XTR",
            prices=[LabeledPrice(label="Тест", amount=1)],
        )
    except TelegramAPIError as error:
        logger.warning("Invoice link for the widget test not created: %s", error)
        return None


async def on_widget_query(query: WidgetQuery, bot: Bot) -> None:
    """Answers any query with a short line; «ed:N» also has the bot change the widget's data."""
    await query.answer(hello.reply_to(query.data))
    if query.data.startswith(hello.EDIT_PREFIX) and query.chat and query.message_id:
        count = hello.counter_of(query.data)
        try:
            await bot(
                EditMessageWidgetData(
                    chat_id=query.chat.id,
                    message_id=query.message_id,
                    chat_data=hello.chat_data(count),
                )
            )
        except TelegramAPIError as error:
            logger.warning("editMessageWidgetData refused: %s", error)


def register(router: WidgetRouter) -> None:
    router.message.register(on_widgettest, Command("widgettest"))
    router.widget_query.filter(common.admin_only)
    router.widget_query.register(on_widget_query, ~F.data.startswith("v1:"))  # v1 is the card's

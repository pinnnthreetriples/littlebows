"""`/widgettest`: sends the test widget to the admin who asked. Not in any command menu."""

import logging

from aiogram import Bot, F, Router
from aiogram.exceptions import TelegramAPIError
from aiogram.filters import Command, CommandObject
from aiogram.types import LabeledPrice, Message, WidgetQuery

from shop_bot.services.widgets import hello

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
    try:
        await bot.send_widget(
            chat_id=message.chat.id,
            html=hello.PROBE_HTML if args == ["probe"] else hello.HELLO_HTML,
            chat_data=hello.chat_data(0, link),
            caption=None if args == ["nocaption"] else hello.CAPTION,
            allow_queries=True,
        )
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


async def on_widget_query(query: WidgetQuery, bot: Bot) -> str:
    """Answers any query with a short line; «ed:N» also has the bot change the widget's data."""
    if query.data.startswith(hello.EDIT_PREFIX) and query.chat and query.message_id:
        try:
            await bot.edit_message_widget_data(
                chat_id=query.chat.id,
                message_id=query.message_id,
                chat_data=hello.chat_data(hello.counter_of(query.data)),
            )
        except TelegramAPIError as error:
            logger.warning("editMessageWidgetData refused: %s", error)
    return hello.reply_to(query.data)


def register(router: Router) -> None:
    router.message.register(on_widgettest, Command("widgettest"))
    # Only the test widget's own queries: real widgets must not get its answers.
    router.widget_query.register(
        on_widget_query, F.data.startswith((hello.ASK_PREFIX, hello.EDIT_PREFIX))
    )

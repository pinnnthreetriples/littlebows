"""Typed values of the user's card: the search, videos and tries to give, a message to send."""

from typing import Any

from aiogram.exceptions import TelegramAPIError, TelegramForbiddenError
from aiogram.types import Message

from shop_bot.handlers.admin.common import finish_input, on_input
from shop_bot.handlers.admin.game_ask import parse_videos
from shop_bot.handlers.admin.users import card_panel, get_user
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.services.errors import Notice
from shop_bot.services.games.deliver import send_prize
from shop_bot.services.notify import to_client
from shop_bot.services.user_admin import give_tries, give_videos

TRIES_MAX = 1000


@on_input("user_find")
async def on_find(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    user = await ctx.uow.users.find(message.text or "")
    if user is None:
        raise Notice("Не нашёл такого пользователя. Он должен хотя бы раз нажать /start.")
    await finish_input(ctx)
    await show(message, await card_panel(ctx, user), ctx.bot)


@on_input("user_videos")
async def on_videos(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    user = await get_user(ctx, int(payload["user_id"]))
    count = parse_videos(message.text or "", minimum=1)
    order = await give_videos(ctx.uow, user.id, count)
    await ctx.uow.commit()  # the videos are the user's before they are sent
    if ctx.maker is not None:
        await send_prize(ctx.bot, ctx.maker, order.id)
    await finish_input(ctx)
    note = f"🎬 Выдано видео: {len(order.content.splitlines())}. Они отправлены в чат."
    await show(message, await card_panel(ctx, user, note), ctx.bot)


@on_input("user_tries")
async def on_tries(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    user = await get_user(ctx, int(payload["user_id"]))
    raw = (message.text or "").strip()
    if not raw.isdigit() or not 1 <= int(raw) <= TRIES_MAX:
        raise Notice(f"Нужно целое число попыток от 1 до {TRIES_MAX}.")
    total = await give_tries(ctx.uow, user.id, int(raw))
    await to_client(ctx.bot, ctx.uow, user.id, "🍀 Попыток в подарок: {count}", count=int(raw))
    await finish_input(ctx)
    note = f"🍀 Выдано попыток: {raw}. Теперь на счёте: {total}."
    await show(message, await card_panel(ctx, user, note), ctx.bot)


@on_input("user_msg")
async def on_message(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    user = await get_user(ctx, int(payload["user_id"]))
    try:
        await ctx.bot.copy_message(user.id, message.chat.id, message.message_id)
    except TelegramForbiddenError as error:
        user.blocked = True  # the user stopped the bot: the others' broadcasts skip them too
        raise Notice("Пользователь остановил бота: сообщение не доставлено.") from error
    except TelegramAPIError as error:
        raise Notice(f"Telegram не отправил сообщение: {error.message}") from error
    await finish_input(ctx)
    await show(message, await card_panel(ctx, user, "💬 Сообщение отправлено."), ctx.bot)

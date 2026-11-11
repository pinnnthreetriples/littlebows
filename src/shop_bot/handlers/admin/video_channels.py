"""Resolve channel settings consistently for both isolated video sources."""

from aiogram.exceptions import TelegramAPIError

from shop_bot.handlers.context import Ctx
from shop_bot.services.channel_posts import CHANNEL_KEY
from shop_bot.services.errors import Notice


async def resolve_channel(ctx: Ctx, raw: str) -> str:
    if raw == "0":
        return ""
    if raw.startswith("@"):
        reference: int | str = raw
    elif raw.startswith("-100") and raw[1:].isdecimal() and len(raw) < 24:
        reference = int(raw)
    else:
        raise Notice("Пришлите ID вида -100… или @username канала.")
    try:
        chat = await ctx.bot.get_chat(reference)
    except TelegramAPIError as error:
        raise Notice("Не удалось открыть канал. Проверьте ID и права бота.") from error
    if chat.type != "channel":
        raise Notice("Нужен Telegram-канал.")
    return str(chat.id)


async def set_channel(ctx: Ctx, raw: str, key: str = CHANNEL_KEY) -> None:
    channel = await resolve_channel(ctx, raw)
    if not await ctx.uow.video_channels.configure(key, channel):
        raise Notice(
            "Для первых видео нужен отдельный канал, отличный от основного. "
            "Для обмена ролями откройте «Оба канала → Поменять местами»."
        )

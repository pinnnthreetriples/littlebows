"""Resolve channel settings consistently for both isolated video sources."""

from aiogram.exceptions import TelegramAPIError

from shop_bot.handlers.context import Ctx
from shop_bot.repos.video_starter import CHANNEL, ENABLED
from shop_bot.services.channel_posts import CHANNEL_KEY
from shop_bot.services.errors import Notice


async def set_channel(ctx: Ctx, raw: str, key: str = CHANNEL_KEY) -> None:
    if raw == "0":
        channel_id = ""
    else:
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
        channel_id = str(chat.id)
    other = CHANNEL if key == CHANNEL_KEY else CHANNEL_KEY
    saved = await ctx.uow.settings.get(other)
    if channel_id and saved and channel_id.removeprefix("-100") == saved.removeprefix("-100"):
        raise Notice("Для первых видео нужен отдельный канал, отличный от основного.")
    if key == CHANNEL and channel_id != await ctx.uow.settings.get(CHANNEL):
        await ctx.uow.settings.set(ENABLED, "0")
        await ctx.uow.video_starter.set_sequence([])
        await ctx.uow.video_starter.isolate_channel(channel_id)
    await ctx.uow.settings.set(key, channel_id)

"""Resolve channel settings consistently for both isolated video sources."""

from aiogram.exceptions import TelegramAPIError
from aiogram.types import Chat, ChatFullInfo

from shop_bot.handlers.context import Ctx
from shop_bot.services.channel_posts import CHANNEL_KEY
from shop_bot.services.errors import Notice


async def inspect_channel(ctx: Ctx, raw: str) -> Chat | ChatFullInfo | None:
    if raw == "0":
        return None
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
    return chat


def channel_reference(raw: str, chat: Chat | ChatFullInfo | None) -> tuple[str, set[str]]:
    if chat is None:
        return "", set()
    usernames = {name for name in (chat.username, raw if raw.startswith("@") else None) if name}
    return str(chat.id), usernames


async def set_channel(ctx: Ctx, raw: str, key: str = CHANNEL_KEY) -> None:
    chat = await inspect_channel(ctx, raw)
    channel, usernames = channel_reference(raw, chat)
    if not await ctx.uow.video_channels.configure(key, channel, usernames=usernames):
        raise Notice(
            "Для первых видео нужен отдельный канал, отличный от основного. "
            "Для обмена ролями откройте «Оба канала → Поменять местами»."
        )

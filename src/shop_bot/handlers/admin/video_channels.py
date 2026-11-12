"""Resolve channel settings consistently for both isolated video sources."""

from aiogram.exceptions import TelegramAPIError
from aiogram.types import Chat, ChatFullInfo

from shop_bot.handlers.context import Ctx
from shop_bot.repos.video_channels import ArchiveSourceRequired
from shop_bot.repos.video_starter import CHANNEL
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
    other = CHANNEL if key == CHANNEL_KEY else CHANNEL_KEY
    saved = await ctx.uow.settings.get(other, fresh=True)
    chat = await inspect_channel(ctx, raw)
    channel, usernames = channel_reference(raw, chat)
    resolved = saved
    if channel and saved.startswith("@"):
        opposite = await inspect_channel(ctx, saved)
        resolved, _ = channel_reference(saved, opposite)
    try:
        changed = await ctx.uow.video_channels.configure(
            key, channel, usernames=usernames, expected_other=(saved, resolved)
        )
    except ArchiveSourceRequired as error:
        await ctx.uow.rollback()
        raise Notice(
            "В этом канале есть видео обычного архива, а основной канал не настроен. "
            "Сначала сохраните основной канал в «Настройки → Каналы видео», "
            "затем выберите отдельный канал новичков. Архив не изменён."
        ) from error
    if not changed:
        await ctx.uow.rollback()
        raise Notice(
            "Для первых видео нужен отдельный канал, отличный от основного. "
            "Если настройки изменились, откройте их заново. "
            "Для обмена ролями откройте «Оба канала → Поменять местами»."
        )

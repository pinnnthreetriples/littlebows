"""Resolve channel settings consistently for the three isolated video sources."""

from aiogram.exceptions import TelegramAPIError
from aiogram.types import Chat, ChatFullInfo

from shop_bot.handlers.context import Ctx
from shop_bot.repos.video_channel_sources import KEYS, ROLE_KEYS
from shop_bot.repos.video_channels import (
    ArchiveSourceRequired,
    PremiumVideosInChannel,
    PromotionRequired,
)
from shop_bot.services import admin_journal
from shop_bot.services.channel_posts import CHANNEL_KEY
from shop_bot.services.errors import Notice

# What each channel setting is called in the admins' journal, in the order of ROLE_KEYS.
ROLES = dict(zip(ROLE_KEYS.values(), ("основной", "для новичков", "премиум"), strict=True))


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


async def _others(ctx: Ctx, key: str, channel: str) -> dict[str, tuple[str, str]]:
    """Each other role's channel as saved and as resolved to an ID, so a saved `@username` can
    be told apart from the new channel."""
    others: dict[str, tuple[str, str]] = {}
    for other in (value for value in KEYS if value != key):
        saved = await ctx.uow.settings.get(other, fresh=True)
        resolved = saved
        if channel and saved.startswith("@"):
            resolved, _ = channel_reference(saved, await inspect_channel(ctx, saved))
        others[other] = (saved, resolved)
    return others


async def set_channel(ctx: Ctx, raw: str, key: str = CHANNEL_KEY, *, confirm: bool = False) -> None:
    chat = await inspect_channel(ctx, raw)
    channel, usernames = channel_reference(raw, chat)
    others = await _others(ctx, key, channel)
    before = await ctx.uow.settings.get(key)
    try:
        changed = await ctx.uow.video_channels.configure(
            key, channel, usernames=usernames, expected_others=others, confirm=confirm
        )
    except ArchiveSourceRequired as error:
        await ctx.uow.rollback()
        raise Notice(
            "В этом канале есть видео обычного архива, а основной канал не настроен. "
            "Сначала сохраните основной канал в «Видео › Каналы», "
            "затем выберите отдельный канал новичков. Архив не изменён."
        ) from error
    except PremiumVideosInChannel as error:
        await ctx.uow.rollback()
        raise Notice(
            "В этом канале уже есть премиум-видео: он не может быть основным или каналом "
            "новичков. Премиум-видео остаются премиум; выберите другой канал."
        ) from error
    except PromotionRequired:
        await ctx.uow.rollback()
        raise
    if not changed:
        await ctx.uow.rollback()
        raise Notice(
            "Нужен отдельный канал, отличный от основного, канала новичков и премиум-канала. "
            "Если настройки изменились, откройте их заново. "
            "Для обмена ролями откройте «Видео › Каналы → Поменять местами»."
        )
    if channel != before:
        after = admin_journal.CHANGED if channel else "отключён"
        admin_journal.note(ctx.uow, ctx.uow.actor, "channel", ROLES[key], after=after)

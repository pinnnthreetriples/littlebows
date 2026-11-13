"""What Telegram says about a configured video channel, for the admin screens."""

from dataclasses import dataclass

from aiogram.exceptions import TelegramAPIError
from aiogram.types import Chat, Message

from shop_bot.handlers.context import Ctx

ADMIN_STATUSES = ("administrator", "creator")


@dataclass(frozen=True)
class ChannelInfo:
    ref: str = ""
    title: str = ""
    reachable: bool = False
    bot_admin: bool = False

    @property
    def name(self) -> str:
        if not self.ref:
            return "не подключён"
        return f"«{self.title}» · {self.ref}" if self.title else self.ref

    @property
    def healthy(self) -> bool:
        """The channel is set, the bot sees it and is its administrator."""
        return bool(self.ref) and self.reachable and self.bot_admin

    @property
    def access(self) -> str:
        if not self.ref:
            return ""
        if not self.reachable:
            return "❌ Бот не видит канал: проверьте ID и добавьте бота в канал."
        if not self.bot_admin:
            return "⚠️ Бот не администратор канала: новые видео не будут приходить сами."
        return "✅ Бот — администратор: новые видео подхватываются сами."


def reference(raw: str) -> int | str:
    return int(raw) if raw.lstrip("-").isdecimal() else raw


async def channel_info(ctx: Ctx, ref: str) -> ChannelInfo:
    if not ref:
        return ChannelInfo()
    try:
        chat = await ctx.bot.get_chat(reference(ref))
    except TelegramAPIError:
        return ChannelInfo(ref)
    if not isinstance(chat, Chat):
        return ChannelInfo(ref)
    title = chat.title or ""
    try:
        member = await ctx.bot.get_chat_member(chat.id, ctx.bot.id)
    except TelegramAPIError:
        return ChannelInfo(ref, title, reachable=True)
    return ChannelInfo(ref, title, True, getattr(member, "status", "") in ADMIN_STATUSES)


def channel_input(message: Message) -> str:
    """A channel is named by its ID, its @username or by any post forwarded from it."""
    origin = message.forward_origin
    if origin is not None and origin.type == "channel":
        return str(origin.chat.id)
    return (message.text or "").strip()

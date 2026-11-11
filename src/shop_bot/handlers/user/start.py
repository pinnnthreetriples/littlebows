from aiogram import F, Router
from aiogram.filters import CommandObject, CommandStart, StateFilter
from aiogram.types import Message

from shop_bot.db.models.shop import User
from shop_bot.handlers.context import Ctx, make_ctx, run
from shop_bot.handlers.ui import reply_hint, show
from shop_bot.handlers.user.navigation import CLIENT_HINT
from shop_bot.services import admins
from shop_bot.services.commands import START_WORDS
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t

ADMIN_BUTTON = "⚙️ Админка"


async def _register(ctx: Ctx, message: Message, args: str) -> User:
    user = message.from_user
    record, _ = await ctx.uow.users.touch(
        ctx.user_id,
        user.username if user else None,
        (user.first_name if user else "")[:128],
        args or None,
    )
    return record


async def _restart(message: Message, data: dict[str, object], args: str, *, pick: bool) -> None:
    ctx = make_ctx(message, data)
    record = await _register(ctx, message, args)
    await ctx.state.clear()
    # A command sends a new screen: editing the old one in place is invisible to a user who
    # cleared the chat on their side, and the command itself is deleted, so nothing would show.
    if pick or record.lang is None:  # /start asks for the language; the menu comes after it
        await run(message, ctx, "language", fresh=True)
        return
    await run(message, ctx, "main", fresh=True)


async def on_start(message: Message, command: CommandObject, **data: object) -> None:
    args = command.args or ""
    if args.startswith("support_"):
        await _support_link(message, data, args.removeprefix("support_"))
        return
    if args.startswith("archive_"):
        if message.chat.type != "private":
            await reply_hint(message, t(CLIENT_HINT))
            return
        raw = args.removeprefix("archive_")
        valid = raw.isascii() and raw.isdecimal() and len(raw) <= 19
        issue_id = int(raw) if valid else 0
        ctx = make_ctx(message, data, issue_id if 0 < issue_id < 2**63 else 0)
        await ctx.state.clear()
        await run(message, ctx, "archive_video", fresh=True)
        return
    await _restart(message, data, (command.args or "")[:64], pick=True)


async def _support_link(message: Message, data: dict[str, object], thread: str) -> None:
    from shop_bot.handlers.admin.support import card_panel

    ctx = make_ctx(message, data)
    if message.chat.type != "private" or not await admins.is_admin(
        ctx.uow, ctx.config, ctx.user_id
    ):
        await reply_hint(message, t("Доступ закрыт."))
        return
    if (
        not thread.isascii()
        or not thread.isdigit()
        or len(thread) > 19
        or not 0 < int(thread) < 2**63
    ):
        await reply_hint(message, t("Этот раздел пока не настроен."))
        return
    await _register(ctx, message, "")
    await ctx.state.clear()
    try:
        screen = await card_panel(ctx, int(thread))
    except Notice as notice:
        await reply_hint(message, str(notice))
        return
    screen.fresh = True
    await show(message, screen, ctx.bot)


async def on_start_word(message: Message, **data: object) -> None:
    await _restart(message, data, "", pick=False)


def register(router: Router) -> None:
    router.message.register(on_start, CommandStart(), F.from_user)
    router.message.register(
        on_start_word, StateFilter(None), F.from_user, F.text.lower().strip().in_(START_WORDS)
    )

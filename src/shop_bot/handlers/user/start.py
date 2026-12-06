from aiogram import F, Router
from aiogram.filters import CommandObject, CommandStart, StateFilter
from aiogram.types import Message

from shop_bot.db.models.shop import User
from shop_bot.handlers.context import Ctx, make_ctx, run
from shop_bot.handlers.ui import reply_hint
from shop_bot.handlers.user.navigation import CLIENT_HINT
from shop_bot.services.commands import START_WORDS
from shop_bot.services.i18n import t
from shop_bot.services.newbie_offer import START as OFFER_START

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


async def _open_videos(message: Message, data: dict[str, object]) -> None:
    """/start videos: «Купить видео −50%» of the Mini App's offer opens the regular videos, where
    the discount applies (services/newbie_offer.py)."""
    ctx = make_ctx(message, data)
    record = await _register(ctx, message, "")
    await ctx.state.clear()
    await run(message, ctx, "videos_regular" if record.lang else "language", fresh=True)


async def on_start(message: Message, command: CommandObject, **data: object) -> None:
    args = command.args or ""
    if args == OFFER_START and message.chat.type == "private":
        await _open_videos(message, data)
        return
    if args.startswith("support_"):  # the retired link of a support dialogue: a plain /start
        args = ""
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
    await _restart(message, data, args[:64], pick=True)


async def on_start_word(message: Message, **data: object) -> None:
    await _restart(message, data, "", pick=False)


def register(router: Router) -> None:
    router.message.register(on_start, CommandStart(), F.from_user)
    router.message.register(
        on_start_word, StateFilter(None), F.from_user, F.text.lower().strip().in_(START_WORDS)
    )

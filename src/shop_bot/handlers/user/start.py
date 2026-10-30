from aiogram import F, Router
from aiogram.filters import CommandObject, CommandStart, StateFilter
from aiogram.types import Message

from shop_bot.db.models.shop import User
from shop_bot.handlers.context import Ctx, make_ctx, run
from shop_bot.keyboards.builder import reply_keyboard
from shop_bot.services.commands import START_WORDS
from shop_bot.services.live_screen import hint

REF_PREFIX = "ref"
ADMIN_BUTTON = "⚙️ Админка"
ADMIN_NOTE = "Вы администратор: управление магазином — по кнопке «⚙️ Админка» внизу."


def _referrer(args: str, user_id: int) -> int | None:
    if not args.startswith(REF_PREFIX) or not args[len(REF_PREFIX) :].isdigit():
        return None
    referrer = int(args[len(REF_PREFIX) :])
    return None if referrer == user_id else referrer


async def _register(ctx: Ctx, message: Message, args: str) -> User:
    user = message.from_user
    referrer_id = _referrer(args, ctx.user_id)
    source = REF_PREFIX if referrer_id else args or None
    record, created = await ctx.uow.users.touch(
        ctx.user_id,
        user.username if user else None,
        (user.first_name if user else "")[:128],
        source,
    )
    if created and referrer_id and await ctx.uow.users.get(referrer_id) is not None:
        record.referrer_id = referrer_id
    return record


async def admin_note(ctx: Ctx) -> None:
    await hint(ctx.bot, ctx.user_id, ADMIN_NOTE, reply_markup=reply_keyboard(ADMIN_BUTTON))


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
    if data.get("is_admin"):  # a new screen clears earlier hints, so the note goes out last
        await admin_note(ctx)


async def on_start(message: Message, command: CommandObject, **data: object) -> None:
    await _restart(message, data, (command.args or "")[:64], pick=True)


async def on_start_word(message: Message, **data: object) -> None:
    await _restart(message, data, "", pick=False)


def register(router: Router) -> None:
    router.message.register(on_start, CommandStart(), F.from_user)
    router.message.register(
        on_start_word, StateFilter(None), F.from_user, F.text.lower().strip().in_(START_WORDS)
    )

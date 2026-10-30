from aiogram import F, Router
from aiogram.filters import CommandObject, CommandStart, StateFilter
from aiogram.types import Message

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


async def _register(ctx: Ctx, message: Message, args: str) -> None:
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


async def _restart(message: Message, data: dict[str, object], args: str) -> None:
    ctx = make_ctx(message, data)
    await _register(ctx, message, args)
    await ctx.state.clear()
    await run(message, ctx, "main")
    if data.get("is_admin"):
        # After the screen: it replaces the previous screen and its hints, so the note stays under it.
        await hint(ctx.bot, ctx.user_id, ADMIN_NOTE, reply_markup=reply_keyboard(ADMIN_BUTTON))


async def on_start(message: Message, command: CommandObject, **data: object) -> None:
    await _restart(message, data, (command.args or "")[:64])


async def on_start_word(message: Message, **data: object) -> None:
    await _restart(message, data, "")


def register(router: Router) -> None:
    router.message.register(on_start, CommandStart(), F.from_user)
    router.message.register(
        on_start_word, StateFilter(None), F.from_user, F.text.lower().strip().in_(START_WORDS)
    )

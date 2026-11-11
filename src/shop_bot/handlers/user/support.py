"""Persistent support input; browsing history does not implicitly capture shop input."""

from aiogram import F, Router
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import Message

from shop_bot.handlers.context import Ctx, make_ctx, run, support_private, view
from shop_bot.handlers.ui import show
from shop_bot.handlers.user import support_history
from shop_bot.repos.uow import Uow
from shop_bot.services import support
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose


class SupportState(StatesGroup):
    message = State()  # keep the old state name valid across the migration


async def _write(ctx: Ctx) -> Rendered:
    if not ctx.config.support_enabled:
        raise Notice(t("Поддержка временно недоступна. Попробуйте позже."))
    if not ctx.edit_mode:
        await ctx.state.set_state(SupportState.message)
    return await compose(ctx.uow, "support_write", admin=ctx.edit_mode)


@view("support_write")
async def write_view(ctx: Ctx) -> Rendered:
    state = await ctx.state.get_state()
    if state and state != SupportState.message.state and not ctx.edit_mode:
        return await compose(ctx.uow, "support_switch")
    return await _write(ctx)


@view("support_confirm")
async def confirm_view(ctx: Ctx) -> Rendered:
    await ctx.put(admin_input=None, support_entered=True)
    return await _write(ctx)


@view("support_stay")
async def stay_view(ctx: Ctx) -> Rendered:
    return await compose(ctx.uow, "support_stay", admin=ctx.edit_mode)


async def on_cancel(message: Message, **data: object) -> None:
    await run(message, make_ctx(message, data), "main", fresh=True)


async def on_support_message(message: Message, **data: object) -> None:
    if not await support_private(message):
        return
    ctx = make_ctx(message, data)
    try:
        await support.accept(ctx.uow, ctx.config, message, ctx.user_id)
    except Notice as notice:
        screen = await compose(ctx.uow, "support_error", tail=t(str(notice)))
    else:
        await ctx.state.set_state(SupportState.message)
        screen = await compose(ctx.uow, "support_sent")
    # A message is an accepted historical source, not a disposable UI input.
    await show(message, screen, ctx.bot, keep_input=True)


async def _known_reply(message: Message, uow: Uow) -> bool:
    reply = message.reply_to_message
    if (
        reply is None
        or message.chat.type != "private"
        or message.from_user is None
        or message.bot is None
        or (message.text or "").startswith("/")
    ):
        return False
    ref = await uow.support.telegram_ref(message.bot.id, message.chat.id, reply.message_id)
    if ref is None or ref.kind != "reply":
        return False
    thread = await uow.support.get_thread(ref.thread_id)
    return thread is not None and thread.user_id == message.from_user.id


async def on_reply(message: Message, state: FSMContext, **data: object) -> None:
    ctx = make_ctx(message, {**data, "state": state})
    current = await state.get_state()
    if current and current != SupportState.message.state:
        screen = await compose(
            ctx.uow, "support_switch", tail=t("После перехода отправьте сообщение ещё раз.")
        )
        await show(message, screen, ctx.bot, keep_input=True)
        return
    await on_support_message(message, state=state, **data)


def register_reply(router: Router) -> None:
    router.message.register(on_reply, _known_reply)


def register(router: Router) -> None:
    support_history.register(router)
    router.message.register(on_cancel, SupportState.message, Command("cancel"))
    router.message.register(on_support_message, SupportState.message, ~F.text.startswith("/"))

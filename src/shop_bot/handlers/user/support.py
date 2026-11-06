"""«💬 Поддержка»: one message of the user (any kind) goes to the admins; /cancel leaves."""

from aiogram import F, Router
from aiogram.filters import Command
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import Message

from shop_bot.handlers.context import Ctx, make_ctx, run, view
from shop_bot.handlers.ui import reply_hint
from shop_bot.services.i18n import mark, t
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose
from shop_bot.services.support import forward

FAILED = mark("Не удалось отправить сообщение. Попробуйте чуть позже.")


class SupportState(StatesGroup):
    message = State()


@view("support")
async def support_view(ctx: Ctx) -> Rendered:
    await ctx.state.set_state(SupportState.message)
    return await compose(ctx.uow, "support", admin=ctx.edit_mode)


async def on_cancel(message: Message, **data: object) -> None:
    await run(message, make_ctx(message, data), "main", fresh=True)  # the menu clears the state


async def on_support_message(message: Message, **data: object) -> None:
    ctx = make_ctx(message, data)
    if not await forward(ctx.bot, ctx.config, ctx.uow, message, ctx.user_id):
        await reply_hint(message, t(FAILED))
        return
    await ctx.state.set_state(None)
    await run(message, ctx, "support_sent")


def register(router: Router) -> None:
    router.message.register(on_cancel, SupportState.message, Command("cancel"))
    router.message.register(on_support_message, SupportState.message, ~F.text.startswith("/"))

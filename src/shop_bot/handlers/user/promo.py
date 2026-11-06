"""«🏷 Ввести промокод» on the payment screen: the buyer sends a code, the screen comes back with
the new prices (see services/promo.py); «✖️ Убрать промокод» takes it off."""

from aiogram import F, Router
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import Message

from shop_bot.handlers.context import Ctx, make_ctx, run, view
from shop_bot.handlers.ui import reply_hint
from shop_bot.handlers.user.pay import pay_screen
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.payables import unpack_arg
from shop_bot.services.promo import apply
from shop_bot.services.purchases import kind_by_code
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

PAY_METHODS = "pay_methods"


class PromoState(StatesGroup):
    code = State()


@view("promo_enter")
async def enter_view(ctx: Ctx) -> Rendered:
    """`ctx.arg` is the payment screen's argument: what is being bought."""
    kind_by_code(unpack_arg(ctx.arg)[0])  # a Notice when pressed outside a payment screen
    await ctx.state.set_state(PromoState.code)
    await ctx.put(promo_arg=ctx.arg)
    return await compose(ctx.uow, "promo_ask", arg=ctx.arg, admin=ctx.edit_mode)


@view("promo_clear")
async def clear_view(ctx: Ctx) -> Rendered:
    code, item = unpack_arg(ctx.arg)
    await ctx.uow.users.clear_promo(ctx.user_id)
    await ctx.uow.commit()
    return await pay_screen(ctx, kind_by_code(code).key, item)


async def on_code(message: Message, **data: object) -> None:
    ctx = make_ctx(message, data)
    arg = int(await ctx.get("promo_arg", 0))
    try:
        kind = kind_by_code(unpack_arg(arg)[0])
        # Not cut: codes are at most 32 characters long, so a longer text simply matches none.
        await apply(ctx.uow, ctx.user_id, message.text or "", kind.key, utc_now())
    except Notice as notice:
        await reply_hint(message, str(notice))  # the input stays open: try another code
        return
    ctx.arg = arg
    await run(message, ctx, PAY_METHODS)


def register(router: Router) -> None:
    router.message.register(on_code, PromoState.code, F.text)

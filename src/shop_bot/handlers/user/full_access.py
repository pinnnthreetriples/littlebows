"""«💎 Полный доступ»: the tariffs on sale as buttons, then a tariff: its payment screen
(handlers/user/pay.py), or its link when the user has already bought it."""

from shop_bot.handlers.context import Ctx, view
from shop_bot.handlers.user.pay import pay_screen
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb, SysCb
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import admin_row, compose
from shop_bot.services.tariff_texts import name_of
from shop_bot.services.tariffs import GONE, SOURCE, for_sale, link_screen, on_sale

OPEN = "full_access_tariff"


@view("full_access")
async def list_view(ctx: Ctx) -> Rendered:
    await ctx.state.set_state(None)
    await ctx.uow.visits.mark(ctx.user_id, "full_access")
    tariffs = await on_sale(ctx.uow)
    if not tariffs:
        return await compose(ctx.uow, "full_access_soon", admin=ctx.edit_mode)
    tariff = [cb(name_of(x), SysCb(name=OPEN, arg=x.id).pack(), style="primary") for x in tariffs]
    rows: Rows = [[button] for button in tariff]
    return await compose(
        ctx.uow,
        "full_access",
        slots={"tariffs": rows},
        admin=ctx.edit_mode,
        admin_rows=await _admin_rows(ctx) if ctx.edit_mode else None,
    )


async def _admin_rows(ctx: Ctx) -> Rows:
    screen = await ctx.uow.screens.get("full_access")
    return [
        admin_row(screen.id if screen else 0),
        [cb("⚙️ Тарифы: цены и ссылки", AdmCb(section="tariffs").pack())],
    ]


@view(OPEN)
async def tariff_view(ctx: Ctx) -> Rendered:
    """`ctx.arg` is the tariff id. Bought: «уже куплено» with the link, instead of a payment."""
    bought = await ctx.uow.tariffs.bought(ctx.user_id, ctx.arg)
    if bought is not None:
        return await link_screen(ctx.uow, "full_access_owned", bought, ctx.edit_mode)
    tariff = await ctx.uow.tariffs.get(ctx.arg)
    if tariff is None or not for_sale(tariff):
        raise Notice(t(GONE))
    return await pay_screen(ctx, SOURCE, tariff.id)

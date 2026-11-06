"""«🎟 Купить попытки»: the packs (1 / 5 / 10), then the common payment screen
(handlers/user/pay.py); and the switch of the «🍀 Бесплатная попытка снова доступна» reminder."""

from shop_bot.handlers.context import Ctx, view
from shop_bot.handlers.user.pay import pay_screen
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services.errors import Notice
from shop_bot.services.games.reminder import reminder_screen
from shop_bot.services.games.tries import KEY, terms
from shop_bot.services.i18n import mark, t
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import compose

BUY = "tries_buy"
REMINDER_ON = mark("Напоминания включены.")
REMINDER_OFF = mark("Напоминания выключены.")


@view("tries")
async def tries_view(ctx: Ctx) -> Rendered:
    """The packs, each a button with its price; the screen's own text says how tries work."""
    await ctx.state.set_state(None)
    current = await terms(ctx.uow)
    rows: Rows = [
        [
            cb(
                f"🎟 ×{pack['count']} · ⭐ {pack['stars']} · {usd(pack['cents'])}",
                SysCb(name=BUY, arg=pack["count"]).pack(),
            )
        ]
        for pack in current["packs"]
    ]
    user = await ctx.uow.users.get(ctx.user_id)
    tail = t("Попыток на счёте: {count}", count=user.game_tries) if user else ""
    return await compose(
        ctx.uow, "tries", slots={"tries_packs": rows}, tail=tail, admin=ctx.edit_mode
    )


@view(BUY)
async def buy_view(ctx: Ctx) -> Rendered:
    """`ctx.arg` is the number of tries: the common payment screen for that pack."""
    return await pay_screen(ctx, KEY, ctx.arg)


async def _switch(ctx: Ctx, wanted: bool) -> Rendered:
    user = await ctx.uow.users.get(ctx.user_id)
    if user is None:
        raise Notice(t("Этот раздел пока не настроен."))
    user.luck_reminder = wanted
    screen = await reminder_screen(ctx.uow, ctx.config.webapp_url, wanted, ctx.edit_mode)
    screen.toast = t(REMINDER_ON if wanted else REMINDER_OFF)
    return screen


@view("luck_remind_on")
async def remind_on(ctx: Ctx) -> Rendered:
    return await _switch(ctx, True)


@view("luck_remind_off")
async def remind_off(ctx: Ctx) -> Rendered:
    return await _switch(ctx, False)

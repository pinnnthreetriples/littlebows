"""«🎟 Купить попытки»: the packs (1 / 5 / 10), then the common payment screen
(handlers/user/pay.py); and the switch of the «🍀 Бесплатная попытка снова доступна» reminder."""

from shop_bot.handlers.context import Ctx, view
from shop_bot.handlers.user.games import soon_screen
from shop_bot.handlers.user.pay import pay_screen
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services.errors import Notice
from shop_bot.services.games import new_game
from shop_bot.services.games.reminder import REMINDER_OFF, REMINDER_ON, reminder_screen
from shop_bot.services.games.tries import KEY, pack_label, terms
from shop_bot.services.i18n import t
from shop_bot.services.newbie_offer import PACK, offer_screen
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import compose

BUY = "tries_buy"


@view("tries")
async def tries_view(ctx: Ctx) -> Rendered:
    """The packs, each a button with its price; the screen's own text says how tries work. None
    are sold while the game they are spent in is closed."""
    await ctx.state.set_state(None)
    url = ctx.config.webapp_url
    if url and not await new_game.games_url(ctx.uow, url, ctx.is_admin):
        return await soon_screen(ctx)
    current = await terms(ctx.uow)
    rows: Rows = [
        [
            cb(
                pack_label(pack),
                SysCb(name=BUY, arg=pack["count"]).pack(),
            )
        ]
        for pack in current["packs"]
    ]
    user = await ctx.uow.users.get(ctx.user_id)
    tail = t("Попыток на счёте: {count}", count=user.tries_balance) if user else ""
    return await compose(
        ctx.uow, "tries", slots={"tries_packs": rows}, tail=tail, admin=ctx.edit_mode
    )


@view(BUY)
async def buy_view(ctx: Ctx) -> Rendered:
    """`ctx.arg` is the number of tries: the common payment screen for that pack."""
    return await pay_screen(ctx, KEY, ctx.arg)


@view("newbie_offer")
async def offer_view(ctx: Ctx) -> Rendered:
    """The newbie's offer as the chat shows it (it is sent by services/newbie_offer.py)."""
    return await offer_screen(ctx.uow, ctx.user_id, ctx.config.tz, ctx.edit_mode)


@view("offer_tries")
async def offer_tries_view(ctx: Ctx) -> Rendered:
    """«🎟 5 попыток» of the newbie's offer: the payment screen of that pack, at its usual price."""
    return await pay_screen(ctx, KEY, PACK)


async def _switch(ctx: Ctx, wanted: bool) -> Rendered:
    user = await ctx.uow.users.get(ctx.user_id)
    if user is None:
        raise Notice(t("Этот раздел пока не настроен."))
    user.luck_reminder = wanted
    url = await new_game.games_url(ctx.uow, ctx.config.webapp_url, ctx.is_admin)
    screen = await reminder_screen(ctx.uow, url, ctx.edit_mode)
    screen.toast = t(REMINDER_ON if wanted else REMINDER_OFF)
    return screen


@view("luck_remind_on")
async def remind_on(ctx: Ctx) -> Rendered:
    return await _switch(ctx, True)


@view("luck_remind_off")
async def remind_off(ctx: Ctx) -> Rendered:
    return await _switch(ctx, False)

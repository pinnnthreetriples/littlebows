"""«💰 Оплатить со счёта»: a pack of tries for the stars won in the games (services/account_pay.py). The
screen before the purchase, then the purchase, once for each such screen."""

from shop_bot.handlers.context import Ctx, view
from shop_bot.handlers.user.closed import closed_screen
from shop_bot.handlers.user.pay import pay_screen
from shop_bot.services.account_pay import BUTTON, BUY, agreed, confirm_screen
from shop_bot.services.games.spend import NoStars, PriceChanged
from shop_bot.services.games.tries import KEY, KIND, added_screen
from shop_bot.services.games.tries_for_stars import OFF, AccountOff, buy
from shop_bot.services.i18n import t
from shop_bot.services.payables import unpack_arg
from shop_bot.services.render import Rendered


@view(BUTTON)
async def confirm_view(ctx: Ctx) -> Rendered:
    code, count = unpack_arg(ctx.arg)
    if closed := await closed_screen(ctx, KEY):
        return closed
    if code != KIND.code:
        raise AccountOff(t(OFF))  # nothing but the tries is sold for these stars
    screen = await confirm_screen(ctx.uow, ctx.user_id, count, ctx.edit_mode)
    await ctx.state.set_state(None)
    return screen


@view(BUY)
async def buy_view(ctx: Ctx) -> Rendered:
    """Nothing is taken at another price than the player saw: he is asked again with the new one."""
    if closed := await closed_screen(ctx, KEY):
        return closed
    count, shown = agreed(ctx.arg)
    name = f"bot-{ctx.user_id}-{ctx.arg}"
    try:
        await buy(ctx.uow, ctx.user_id, count, shown, name, pause=False)
    except PriceChanged as notice:
        screen = await confirm_screen(ctx.uow, ctx.user_id, count, ctx.edit_mode)
        screen.toast = str(notice)
        return screen
    except (NoStars, AccountOff) as notice:
        screen = await pay_screen(ctx, KEY, count)
        screen.toast = str(notice)
        return screen
    return await added_screen(ctx.uow, ctx.user_id, ctx.edit_mode)

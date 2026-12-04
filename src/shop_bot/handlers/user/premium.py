"""«💎 Премиум видео»: the way in (the list of offers, the card of the only one, or «sold out»),
an offer's card, and «💎 Купить», which opens the common payment screen (handlers/user/pay.py)."""

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.handlers.context import Ctx, open_view, view
from shop_bot.handlers.user.pay import pay_screen
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t
from shop_bot.services.premium import GONE, SOURCE
from shop_bot.services.premium_card import card, listing
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose


async def shown(ctx: Ctx) -> list[PremiumOffer]:
    """The offers a buyer can open; none while premium sales are switched off."""
    if not await ctx.uow.settings.get_bool("premium_sales", fresh=True):
        return []
    return await ctx.uow.premium.listed()


async def _empty(ctx: Ctx) -> Rendered:
    return await compose(ctx.uow, "premium_empty", admin=ctx.edit_mode)


@view("videos_premium")
async def entry_view(ctx: Ctx) -> Rendered:
    """One offer: its card; several: the list; none: «sold out». `ctx.arg` is the offer a button
    came back from (the payment screen's «Назад»)."""
    await ctx.state.set_state(None)
    offers = await shown(ctx)
    asked = [offer for offer in offers if offer.id == ctx.arg]
    if asked or len(offers) == 1:
        return await card(ctx.uow, (asked or offers)[0], ctx.user_id, ctx.edit_mode)
    if not offers:
        return await _empty(ctx)
    return await listing(ctx.uow, offers, ctx.edit_mode)


@view("premium_empty")
async def empty_view(ctx: Ctx) -> Rendered:
    await ctx.state.set_state(None)
    return await _empty(ctx)


@view("premium_list")
async def list_view(ctx: Ctx) -> Rendered:
    """The card's «Назад»: the list, or the chooser when there is no list to go back to."""
    await ctx.state.set_state(None)
    offers = await shown(ctx)
    if len(offers) < 2 and not ctx.edit_mode:
        return await open_view(ctx, "videos")
    return await listing(ctx.uow, offers, ctx.edit_mode)


async def _offer(ctx: Ctx) -> PremiumOffer:
    """`ctx.arg` is the offer id; one that is not shown (hidden, drafted, sales off) is gone. The
    owner opening the card screen in the editor gets any offer as the example."""
    offers = await shown(ctx)
    found = next((offer for offer in offers if offer.id == ctx.arg), None)
    if found is None and ctx.edit_mode and not ctx.arg:
        found = offers[0] if offers else next(iter(await ctx.uow.premium.all()), None)
    if found is None:
        raise Notice(t(GONE))
    return found


@view("premium_card")
async def card_view(ctx: Ctx) -> Rendered:
    await ctx.state.set_state(None)
    return await card(ctx.uow, await _offer(ctx), ctx.user_id, ctx.edit_mode)


@view("premium_buy")
async def buy_view(ctx: Ctx) -> Rendered:
    """The payment screen of the offer; a Notice says why it cannot be bought (sold out, already
    theirs, Discord)."""
    return await pay_screen(ctx, SOURCE, (await _offer(ctx)).id)

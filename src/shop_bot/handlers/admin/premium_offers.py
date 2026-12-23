"""«🎬 Видео › 💎 Премиум»: the way into the offers of the premium channel. Everyone who is an admin
sees them; only the main admin changes anything (price, edition, state, media, texts, refunds;
services/main_only.py).
Typed values are in premium_inputs.py, the screens in premium_offer_card.py."""

from collections.abc import Awaitable, Callable

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.handlers.admin.common import section
from shop_bot.handlers.admin.premium_asks import (
    ask_description,
    ask_media,
    ask_value,
    get_offer,
)
from shop_bot.handlers.admin.premium_buyers import buyers_panel, mark_handled, owed_panel
from shop_bot.handlers.admin.premium_offer_card import card_panel, confirm_panel, list_panel
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admin_journal
from shop_bot.services.premium_publish import HIDE, PUBLISH, RESTORE, SOLD_OUT, change
from shop_bot.services.render import Rendered

Action = Callable[[Ctx, PremiumOffer, AdmCb], Awaitable[Rendered]]
VALUES = ("name", "stars", "cents", "stock", "more")
STATES = {
    "draft": "черновик",
    "on_sale": "в продаже",
    "hidden": "скрыт",
    "sold_out_manual": "показан распроданным",
}
FLAGS = {"mspoiler": "media_spoiler", "mabove": "media_caption_above"}


async def _card(ctx: Ctx, offer: PremiumOffer, _data: AdmCb) -> Rendered:
    return await card_panel(ctx, offer)


async def _state(ctx: Ctx, offer: PremiumOffer, data: AdmCb) -> Rendered:
    """Publish, hide, show as sold out, put back on sale."""
    before = STATES.get(offer.status, "")
    toast = await change(ctx.uow, offer, data.action)
    after = STATES.get(offer.status, "")
    admin_journal.note(ctx.uow, ctx.user_id, "premium_edit", f"«{offer.name}»", before, after)
    screen = await card_panel(ctx, offer)
    screen.toast = toast
    return screen


async def _confirm(ctx: Ctx, offer: PremiumOffer, _data: AdmCb) -> Rendered:
    return confirm_panel(offer)


async def _value(ctx: Ctx, offer: PremiumOffer, data: AdmCb) -> Rendered:
    return await ask_value(ctx, data.action, offer)


async def _text(ctx: Ctx, offer: PremiumOffer, _data: AdmCb) -> Rendered:
    return await ask_description(ctx, offer)


async def _media(ctx: Ctx, offer: PremiumOffer, _data: AdmCb) -> Rendered:
    return await ask_media(ctx, offer)


async def _flip(ctx: Ctx, offer: PremiumOffer, data: AdmCb) -> Rendered:
    """The spoiler and the text position of the card's media, or taking the media off."""
    if data.action == "mdrop":
        offer.media_file_id, offer.media_kind = None, "photo"
        target = f"«{offer.name}»: картинка"
        admin_journal.note(ctx.uow, ctx.user_id, "premium_edit", target, after="убрана")
        offer.media_spoiler = offer.media_caption_above = False
        return await card_panel(ctx, offer, "🗑 Медиа убрано.\n\n")
    attribute = FLAGS[data.action]
    setattr(offer, attribute, not getattr(offer, attribute))
    return await ask_media(ctx, offer)


async def _buyers(ctx: Ctx, offer: PremiumOffer, _data: AdmCb) -> Rendered:
    return await buyers_panel(ctx, offer.id)


ACTIONS: dict[str, Action] = {
    PUBLISH: _state,
    HIDE: _state,
    SOLD_OUT: _state,
    RESTORE: _state,
    "publish_ask": _confirm,
    "text": _text,
    "media": _media,
    "mdrop": _flip,
    "buyers": _buyers,
    **dict.fromkeys(VALUES, _value),
    **dict.fromkeys(FLAGS, _flip),
}


@section("premium")
async def premium_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "list":
        return await list_panel(ctx)
    if data.action == "owed":
        return await owed_panel(ctx, data.item_id)
    if data.action == "handled":
        return await mark_handled(ctx, data.item_id, int(data.value) if data.value.isdigit() else 0)
    offer = await get_offer(ctx, data.item_id)
    return await ACTIONS.get(data.action, _card)(ctx, offer, data)

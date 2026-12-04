"""«💎 Премиум видео»: one video of the premium channel, sold in a limited edition.

It is a payable of the common payment flow (services/payables.py). The copy is held before the
money comes (services/premium_hold.py); `deliver` turns the hold into a sold copy, makes the order
and queues the video, once, when the invoice is paid. There are no automatic refunds: a payment
with no copy left is written down as "refund_due" and the buyer is sent to support."""

import logging

from aiogram import Bot

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.premium import PremiumOffer, PremiumPurchase
from shop_bot.db.models.shop import Order
from shop_bot.repos.premium_stock import Claim
from shop_bot.repos.uow import Uow
from shop_bot.services.entities import load_entities
from shop_bot.services.errors import Notice
from shop_bot.services.goods import goods_screen
from shop_bot.services.i18n import mark, t
from shop_bot.services.identity import is_discord
from shop_bot.services.lifetime import utc_now
from shop_bot.services.payables import Kind, Payable
from shop_bot.services.premium_hold import GONE, OWNED, SOLD_OUT, lifetime, release, reserve
from shop_bot.services.premium_texts import description_of, name_of
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

logger = logging.getLogger(__name__)
SOURCE = "premium"
DISCORD = mark("Премиум-видео продаются только в Telegram.")


async def for_sale(uow: Uow, offer: PremiumOffer | None) -> bool:
    """Premium videos are on sale, the offer is published and has everything a buyer needs."""
    return (
        offer is not None
        and offer.status == "on_sale"
        and offer.price_stars > 0
        and offer.price_cents > 0
        and await uow.settings.get_bool("premium_sales", fresh=True)
    )


async def quote(uow: Uow, offer_id: int) -> Payable:
    offer = await uow.premium.get(offer_id)
    if offer is None or not await for_sale(uow, offer):
        raise Notice(t(GONE))
    name = name_of(offer)
    text, raw = description_of(offer)
    return Payable(
        kind=SOURCE,
        item=offer.id,
        title=name,
        description=text.strip() or name,
        cents=offer.price_cents,
        stars=offer.price_stars,
        details=text,
        details_entities=tuple(load_entities(raw)),
    )


async def check(uow: Uow, user_id: int, offer_id: int) -> None:
    """A Notice when this buyer cannot buy the offer now: Discord, already theirs, or sold out
    (a buyer who holds the last copy themselves may still pay for it)."""
    offer = await uow.premium.get(offer_id)
    if offer is None:
        raise Notice(t(GONE))
    if is_discord(user_id):
        raise Notice(t(DISCORD))
    if await uow.premium.owns(offer, user_id):
        raise Notice(t(OWNED))
    held = await uow.premium.copy_of(offer.id, user_id)
    if held is None and await uow.premium.left(offer, utc_now()) <= 0:
        raise Notice(t(SOLD_OUT))


async def deliver(uow: Uow, invoice: Invoice) -> int | None:
    """Turns the buyer's hold into a sold copy and queues the video. With no copy to give (the
    hold ended and the edition went to others, or the buyer paid twice) nothing is given: the
    payment is written down as "refund_due" and the invoice still counts as handled, so the bot
    does not try again. A second call for the same invoice changes nothing."""
    known = await uow.premium.purchase_of(invoice.id)
    if known is not None and known.status in ("sold", "refund_due"):
        return known.order_id if known.status == "sold" else None
    offer = await uow.premium.get(invoice.item)
    link = await uow.videos.get(offer.link_id) if offer is not None else None
    if offer is None or link is None:
        raise Notice(t(GONE))
    sold = Claim(offer.id, invoice.user_id, invoice.id, "sold", None, utc_now(), on_sale=False)
    got = await uow.premium.claim(sold)
    if not got:
        await uow.premium.mark_refund_due(offer.id, invoice.user_id, invoice.id)
        logger.warning("Premium offer %s: invoice %s paid, no copy to give", offer.id, invoice.id)
        return None
    order = await uow.orders.add(
        Order(
            user_id=invoice.user_id,
            product_name=f"💎 {offer.name}"[:64],
            price_cents=invoice.cents,
            total_cents=invoice.cents,
            status="delivered",
            content=link.url,
            source=SOURCE,
        )
    )
    purchase = await uow.premium.purchase_of(invoice.id)
    if purchase is not None:
        purchase.order_id = order.id
    await uow.videos.issue(invoice.user_id, order.id, [link])
    if not await uow.deliveries.enqueue(order):
        await uow.premium.undeliver(invoice.id, order)
        logger.error(
            "Premium offer %s: no delivery for invoice %s, owed back", offer.id, invoice.id
        )
        return None
    logger.info("Premium offer %s: copy sold to %s, order %s", offer.id, invoice.user_id, order.id)
    return order.id


async def _owed_screen(uow: Uow, purchase: PremiumPurchase) -> str:
    """The screen of a payment that gave no video, by what went wrong: the video could not be
    queued, the buyer already has the copy (a second payment), or no copy was left."""
    if purchase.order_id is not None:
        return "premium_undelivered"
    mine = await uow.premium.copy_of(purchase.offer_id, purchase.user_id)
    return "premium_duplicate" if mine is not None and mine.status == "sold" else "premium_oversold"


async def bought_screen(uow: Uow, bot: Bot, invoice: Invoice, admin: bool = False) -> Rendered:
    """What the buyer sees once the invoice is handled: the video, or the way to support."""
    purchase = await uow.premium.purchase_of(invoice.id)
    if purchase is not None and purchase.status == "refund_due":
        return await compose(uow, await _owed_screen(uow, purchase), admin=admin)
    order = await uow.orders.get(invoice.order_id) if invoice.order_id else None
    if order is None:
        return await compose(uow, "premium_bought", admin=admin)
    offer = await uow.premium.get(invoice.item)
    head = name_of(offer) if offer is not None else order.product_name
    return await goods_screen(uow, bot, order, "premium_bought", head, admin)


KIND = Kind(
    code=4,
    key=SOURCE,
    quote=quote,
    deliver=deliver,
    screen=bought_screen,
    back="videos_premium",
    check=check,
    reserve=reserve,
    release=release,
    lifetime=lifetime,
)

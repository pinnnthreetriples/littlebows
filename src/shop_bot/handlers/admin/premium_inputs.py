"""Typed values of the premium offer's card: name, description, prices, edition, media. Only
the main admin's answers get here (services/main_only.py)."""

from typing import Any

from aiogram.types import Message

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.handlers.admin.common import on_input
from shop_bot.handlers.admin.game_ask import parse_price
from shop_bot.handlers.admin.premium_asks import (
    DESCRIPTION_MAX,
    STOCK_MAX,
    get_offer,
    parse_count,
)
from shop_bot.handlers.admin.premium_offer_card import card_panel
from shop_bot.handlers.admin.tariff_ask import CLEAR, parse_name, parse_stars
from shop_bot.handlers.context import Ctx, finish_input
from shop_bot.handlers.ui import show
from shop_bot.services import admin_journal
from shop_bot.services.entities import dump_entities
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.media_upload import media_from_message
from shop_bot.services.premium_texts import name_of, set_description, set_name
from shop_bot.services.pricing import usd

PRICE_NOTE = "Новая цена действует для новых счетов: открытые счета держат прежнюю.\n\n"


def _note(ctx: Ctx, offer: PremiumOffer, what: str, before: str, after: str) -> None:
    target = f"«{offer.name}»: {what}"
    admin_journal.changed(ctx.uow, ctx.user_id, "premium_edit", target, before, after)


async def _shown(message: Message, ctx: Ctx, offer: PremiumOffer, note: str = "") -> None:
    """Closes the input and shows the offer's card: the typed message is consumed."""
    await finish_input(ctx)
    await ctx.uow.flush()
    await ctx.uow.refresh(offer)
    await show(message, await card_panel(ctx, offer, note), ctx)


async def _offer_of(ctx: Ctx, payload: dict[str, Any]) -> PremiumOffer:
    return await get_offer(ctx, int(payload["offer_id"]))


@on_input("premium_name")
async def on_name(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    offer = await _offer_of(ctx, payload)
    before = name_of(offer)
    set_name(offer, parse_name(message.text or ""))
    _note(ctx, offer, "название", before, name_of(offer))
    ctx.translate("premium_name", offer.id)  # the Russian name; a no-op in another language
    await _shown(message, ctx, offer)


@on_input("premium_text")
async def on_text(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    offer = await _offer_of(ctx, payload)
    text = message.text or message.caption or ""
    entities = message.entities or message.caption_entities
    if text.strip() in CLEAR:
        text, entities = "", None
    if len(text) > DESCRIPTION_MAX:
        over = len(text) - DESCRIPTION_MAX
        raise Notice(f"Описание длиннее {DESCRIPTION_MAX} символов: сократите на {over}.")
    set_description(offer, text, dump_entities(entities))
    _note(ctx, offer, "описание", "", admin_journal.CHANGED)
    ctx.translate("premium_text", offer.id)
    await _shown(message, ctx, offer)


@on_input("premium_stars")
async def on_stars(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    offer = await _offer_of(ctx, payload)
    before = offer.price_stars
    offer.price_stars = parse_stars(message.text or "")
    _note(ctx, offer, "цена", f"{before} ⭐", f"{offer.price_stars} ⭐")
    await _shown(message, ctx, offer, PRICE_NOTE)


@on_input("premium_cents")
async def on_cents(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    offer = await _offer_of(ctx, payload)
    before = offer.price_cents
    offer.price_cents = parse_price(message.text or "")
    _note(ctx, offer, "цена", usd(before), usd(offer.price_cents))
    await _shown(message, ctx, offer, PRICE_NOTE)


@on_input("premium_stock")
async def on_stock(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    offer = await _offer_of(ctx, payload)
    total = parse_count(message.text or "", "Тираж")
    now, before = utc_now(), offer.stock_total
    if not await ctx.uow.premium.restock(offer.id, total, now):
        taken = await ctx.uow.premium.committed(offer.id, now)
        raise Notice(f"Тираж не может быть меньше {taken}: столько копий продано или в резерве.")
    _note(ctx, offer, "тираж", str(before), str(total))
    await _shown(message, ctx, offer)


@on_input("premium_more")
async def on_more(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    offer = await _offer_of(ctx, payload)
    more = parse_count(message.text or "", "Сколько добавить")
    if not await ctx.uow.premium.add_copies(offer.id, more, STOCK_MAX):
        raise Notice(f"Тираж не может быть больше {STOCK_MAX}.")
    _note(ctx, offer, "добавлено копий", "", str(more))
    await _shown(message, ctx, offer, f"➕ Добавлено копий: {more}.\n\n")


@on_input("premium_media")
async def on_media(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    """The picture, GIF or video of the card; the spoiler and the text position stay as they were."""
    offer = await _offer_of(ctx, payload)
    media = await media_from_message(ctx.bot, ctx.user_id, message)
    offer.media_file_id, offer.media_kind = media.file_id, media.kind
    _note(ctx, offer, "картинка", "", admin_journal.CHANGED)
    await _shown(message, ctx, offer, "🖼 Медиа сохранено.\n\n")

"""Typed values of the «💎 Полный доступ» screens: name, description, link and prices."""

from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import finish_input, on_input
from shop_bot.handlers.admin.game_ask import parse_price
from shop_bot.handlers.admin.tariff_ask import (
    CLEAR,
    DESCRIPTION_MAX,
    parse_name,
    parse_stars,
    parse_url,
)
from shop_bot.handlers.admin.tariffs import card_panel, get_tariff
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.services.entities import dump_entities
from shop_bot.services.errors import Notice
from shop_bot.services.tariff_texts import set_description, set_name


async def _shown(message: Message, ctx: Ctx, tariff_id: int) -> None:
    """Closes the input and shows the tariff's card: the typed message is consumed."""
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, await card_panel(ctx, await get_tariff(ctx, tariff_id)), ctx.bot)


@on_input("tariff_new")
async def on_new(message: Message, ctx: Ctx, _payload: dict[str, Any]) -> None:
    name = parse_name(message.text or "")
    tariff = await ctx.uow.tariffs.add(name)
    ctx.translate("tariff_name", tariff.id)  # the Russian name; a no-op in another language
    await _shown(message, ctx, tariff.id)


@on_input("tariff_name")
async def on_name(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    tariff = await get_tariff(ctx, int(payload["tariff_id"]))
    set_name(tariff, parse_name(message.text or ""))
    ctx.translate("tariff_name", tariff.id)
    await _shown(message, ctx, tariff.id)


@on_input("tariff_text")
async def on_text(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    tariff = await get_tariff(ctx, int(payload["tariff_id"]))
    text = message.text or message.caption or ""
    entities = message.entities or message.caption_entities
    if text.strip() in CLEAR:
        text, entities = "", None
    if len(text) > DESCRIPTION_MAX:
        raise Notice(
            f"Описание длиннее {DESCRIPTION_MAX} символов: сократите на "
            f"{len(text) - DESCRIPTION_MAX}."
        )
    set_description(tariff, text, dump_entities(entities))
    ctx.translate("tariff_text", tariff.id)
    await _shown(message, ctx, tariff.id)


@on_input("tariff_url")
async def on_url(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    tariff = await get_tariff(ctx, int(payload["tariff_id"]))
    tariff.url = parse_url(message.text or "")
    await _shown(message, ctx, tariff.id)


@on_input("tariff_stars")
async def on_stars(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    tariff = await get_tariff(ctx, int(payload["tariff_id"]))
    tariff.price_stars = parse_stars(message.text or "")
    await _shown(message, ctx, tariff.id)


@on_input("tariff_cents")
async def on_cents(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    tariff = await get_tariff(ctx, int(payload["tariff_id"]))
    tariff.price_cents = parse_price(message.text or "")
    await _shown(message, ctx, tariff.id)

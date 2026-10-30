from typing import Any

from aiogram.types import Message

from shop_bot.db.models.catalog import Product
from shop_bot.handlers.admin.common import finish_input, on_input
from shop_bot.handlers.admin.product_fields import fields_panel
from shop_bot.handlers.admin.products import item_panel, product_or_fail, stock_panel
from shop_bot.handlers.context import Ctx, open_view
from shop_bot.handlers.ui import show
from shop_bot.services.backup import DOWNLOAD_ERRORS
from shop_bot.services.entities import (
    custom_emoji_entities,
    custom_emoji_of,
    dump_entities,
    strip_custom_emoji,
)
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import current, set_product_text
from shop_bot.services.limits import text_problem
from shop_bot.services.live_screen import hint
from shop_bot.services.pricing import parse_money
from shop_bot.services.shop import LABELS, set_label
from shop_bot.services.stock_fields import (
    check_lines,
    mismatch_note,
    parse_template,
    rejected_report,
)
from shop_bot.services.translate import fill_translations

MAX_STOCK_LINES = 1000
MAX_FILE_BYTES = 1_000_000
MAX_FIELDS = 20
MAX_LABEL = 64


def product_name(message: Message) -> tuple[str, list[dict]]:
    """Name text with its premium emoji kept as entities; the leading spaces are not trimmed
    so the emoji offsets stay valid."""
    name = (message.text or "").rstrip()
    entities = custom_emoji_entities(message.entities)
    if not strip_custom_emoji(name, entities) or len(name) > 64:
        raise Notice("Название должно быть от 1 до 64 символов, не только из эмодзи.")
    return name, entities


async def _translate(ctx: Ctx, product: Product, part: str) -> str:
    """Fills the other languages from what the admin just saved; a note when some failed."""
    done, wanted = await fill_translations(
        product, part, current(), ctx.config.mymemory_api_base, ctx.config.mymemory_email
    )
    if done == wanted:
        return ""
    return f"🌐 Автоперевод: готово {done} из {wanted} языков. Остальные можно дописать вручную."


async def _finish(message: Message, ctx: Ctx, product: Product, note: str = "") -> None:
    from_card = bool((await ctx.get("admin_input") or {}).get("from_card"))
    await finish_input(ctx)
    await ctx.uow.flush()
    if from_card:
        await ctx.put(product_id=product.id)
        screen = await open_view(ctx, "product")
    else:
        screen = await item_panel(ctx, product)
    await show(message, screen, ctx.bot)
    if note:
        await hint(ctx.bot, ctx.user_id, note)


@on_input("product_name")
async def on_name(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    product = await product_or_fail(ctx, int(payload["product_id"]))
    set_product_text(product, "name", *product_name(message))
    await _finish(message, ctx, product, await _translate(ctx, product, "name"))


@on_input("product_desc")
async def on_desc(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    product = await product_or_fail(ctx, int(payload["product_id"]))
    text = message.text or message.caption or ""
    # A card without a photo is a plain message: Telegram allows 4096 characters, not 1024.
    problem = text_problem(text, with_photo=product.photo_file_id is not None)
    if problem:
        raise Notice(problem)
    entities = dump_entities(message.entities or message.caption_entities)
    set_product_text(product, "desc", text, entities)
    await _finish(message, ctx, product, await _translate(ctx, product, "desc"))


@on_input("product_price")
async def on_price(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    product = await product_or_fail(ctx, int(payload["product_id"]))
    try:
        product.price_cents = parse_money(message.text or "")
    except ValueError as error:
        raise Notice("Нужна цена в долларах, например 15 или 9.99.") from error
    await _finish(message, ctx, product)


@on_input("product_label")
async def on_label(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    key = str(payload["label"])
    text = (message.text or "").rstrip()
    if key not in LABELS or not text or len(text) > 64:
        raise Notice("Подпись должна быть от 1 до 64 символов.")
    await set_label(ctx.uow, key, text, custom_emoji_entities(message.entities))
    await finish_input(ctx)
    await ctx.uow.flush()
    await ctx.put(product_id=int(payload["product_id"]))
    await show(message, await open_view(ctx, str(payload.get("view", "product"))), ctx.bot)


@on_input("product_icon")
async def on_icon(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    product = await product_or_fail(ctx, int(payload["product_id"]))
    if (message.text or "").strip() in {"-", "—"}:
        product.icon_emoji_id = None
    else:
        emoji_id = custom_emoji_of(message)
        if emoji_id is None:
            raise Notice("Это не премиум-эмодзи. Пришлите эмодзи из набора Telegram Premium.")
        product.icon_emoji_id = emoji_id
    await _finish(message, ctx, product)


@on_input("product_file")
async def on_file(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    product = await product_or_fail(ctx, int(payload["product_id"]))
    if not message.document:
        raise Notice("Пришлите файл документом: скрепка → Файл.")
    product.file_id = message.document.file_id
    product.file_name = (message.document.file_name or "file")[:128]
    product.delivery = "file"
    await _finish(message, ctx, product)


@on_input("product_photo")
async def on_photo(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    product = await product_or_fail(ctx, int(payload["product_id"]))
    if not message.photo:
        raise Notice("Пришлите картинку как фото, не файлом.")
    product.photo_file_id = message.photo[-1].file_id
    await _finish(message, ctx, product)


async def stock_numbered(message: Message, ctx: Ctx) -> list[tuple[int, str]]:
    """The non-empty lines of the upload with their line numbers in it."""
    text = message.text or ""
    document = message.document
    if document is not None:
        if not (document.file_name or "").lower().endswith(".txt"):
            raise Notice("Пришлите строки текстом или файл .txt.")
        if (document.file_size or 0) > MAX_FILE_BYTES:
            raise Notice("Файл больше 1 МБ. Разбейте его на части.")
        try:
            buffer = await ctx.bot.download(document)
        except DOWNLOAD_ERRORS as error:
            raise Notice("Telegram не отдал файл. Пришлите его ещё раз.") from error
        text = buffer.read().decode("utf-8-sig", errors="replace") if buffer else ""
    lines = [(n, line.strip()) for n, line in enumerate(text.splitlines(), 1) if line.strip()]
    if not lines:
        raise Notice("Пришлите хотя бы одну строку.")
    if len(lines) > MAX_STOCK_LINES:
        raise Notice(f"За раз можно добавить до {MAX_STOCK_LINES} строк.")
    return lines


async def stock_lines(message: Message, ctx: Ctx) -> list[str]:
    return [line for _, line in await stock_numbered(message, ctx)]


@on_input("product_stock")
async def on_stock(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    product = await product_or_fail(ctx, int(payload["product_id"]))
    lines, rejected = check_lines(await stock_numbered(message, ctx), product.stock_fields)
    report = rejected_report(rejected, len(product.stock_fields))
    if not lines:
        raise Notice(report)
    await ctx.uow.catalog.add_stock(product.id, lines)
    product.delivery = "auto"
    from_card = bool(payload.get("from_card"))
    await finish_input(ctx)
    added = f"Добавлено: {len(lines)} шт. Товар выдаётся со склада."
    await show(message, await stock_panel(ctx, product, from_card), ctx.bot)
    await hint(ctx.bot, ctx.user_id, f"{added}\n{report}" if report else added)


def template_from(message: Message) -> list[dict]:
    fields = parse_template(message.text or "", message.entities)
    if not fields or len(fields) > MAX_FIELDS:
        raise Notice(f"Нужно от 1 до {MAX_FIELDS} полей: эмодзи по порядку или строка на поле.")
    for field in fields:
        empty = not strip_custom_emoji(field["name"], field["entities"]) and not field["entities"]
        if len(field["name"]) > MAX_LABEL or empty:
            raise Notice(f"Название поля — до {MAX_LABEL} символов, текст или премиум-эмодзи.")
    return fields


@on_input("product_fields")
async def on_fields(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    product = await product_or_fail(ctx, int(payload["product_id"]))
    product.stock_fields = template_from(message)
    await finish_input(ctx)
    await ctx.uow.flush()
    unsold = await ctx.uow.catalog.unsold_contents(product.id)
    await show(message, await fields_panel(product, bool(payload.get("from_card"))), ctx.bot)
    await hint(ctx.bot, ctx.user_id, mismatch_note(product.stock_fields, unsold))

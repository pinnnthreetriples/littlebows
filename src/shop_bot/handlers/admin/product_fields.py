"""The field template of a product's stock lines: a screen to look at it, set it or drop it."""

from aiogram.types import MessageEntity

from shop_bot.db.models.catalog import Product
from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.entities import join_lines, shift_entities, utf16_len
from shop_bot.services.limits import TEXT_LIMIT
from shop_bot.services.render import Rendered
from shop_bot.services.stock_fields import SEPARATOR, numbered_template, render_units

FIELDS_HINT = (
    "Полей должно быть столько же, сколько частей строки склада, разделённых "
    f"«{SEPARATOR}», и в том же порядке.\n"
    "Вариант 1: одной строкой пришлите премиум-эмодзи по порядку частей — 📞🔒🛡🗓🤡.\n"
    "Вариант 2: по строке на поле — эмодзи и название, например «📞 Телефон»."
)


def _preview(
    product: Product, preview: list[str], start: int
) -> list[tuple[str, list[MessageEntity]]]:
    if product.stock_fields:
        return [render_units(product.stock_fields, preview, start)]
    return [(f"• {item}", []) for item in preview]


def stock_text(
    product: Product, left: int, preview: list[str], start: int = 1
) -> tuple[str, list[MessageEntity]]:
    """The screen text for one page of units numbered from start; the page loses its last units
    until it fits Telegram's limit (cutting the text would break the entities) and says how many
    did not fit, so no unit is skipped silently."""
    head = "📦 Склад «"
    title = (
        f"{head}{product.name}»: {left} шт.",
        shift_entities(product.name_entities, utf16_len(head)),
    )
    note = []
    if product.delivery != "auto":
        note = [
            ("", []),
            ("Сейчас выдача ручная. Добавленные единицы включат выдачу со склада.", []),
        ]
    for shown in range(len(preview), -1, -1):
        body = [("", []), ("Ближайшие к выдаче:", []), *_preview(product, preview[:shown], start)]
        if shown < len(preview):
            body.append((f"… ещё {len(preview) - shown} не поместились, уменьшите шаблон", []))
        text, entities = join_lines([title, *(body if preview else []), *note])
        if utf16_len(text) <= TEXT_LIMIT:
            break
    return text, entities


async def fields_panel(product: Product, from_card: bool) -> Rendered:
    pid, value = product.id, "card" if from_card else ""
    rows = [
        [cb("✏️ Задать шаблон", adm("products", "ask", pid, value=f"fields.{value}"), "success")],
        [cb("🧹 Убрать шаблон", adm("products", "clearfields", pid, value=value), "danger")],
        [cb("⬅️ Назад", adm("products", "stock", pid, value=value))],
    ]
    head = "🧩 Шаблон полей «"
    title = f"{head}{product.name}»"
    lines = [(title, shift_entities(product.name_entities, utf16_len(head))), ("", [])]
    if product.stock_fields:
        count = f"Полей: {len(product.stock_fields)}. По порядку:"
        lines += [(count, []), numbered_template(product.stock_fields)]
    else:
        lines.append(("Шаблона нет: строки склада выдаются как есть.", []))
    lines += [("", []), (FIELDS_HINT, [])]
    text, entities = join_lines(lines)
    rendered = panel(text, rows)
    rendered.entities = entities
    return rendered


async def _fields(_ctx: Ctx, product: Product, data: AdmCb) -> Rendered:
    return await fields_panel(product, from_card=data.value == "card")


async def _clear_fields(ctx: Ctx, product: Product, data: AdmCb) -> Rendered:
    product.stock_fields = []
    await ctx.uow.flush()
    return await fields_panel(product, from_card=data.value == "card")


FIELD_ACTIONS = {"fields": _fields, "clearfields": _clear_fields}

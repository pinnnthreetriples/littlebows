"""The field template of a product's stock lines: a screen to look at it, set it or drop it."""

from shop_bot.db.models.catalog import Product
from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.entities import join_lines, shift_entities, utf16_len
from shop_bot.services.render import Rendered
from shop_bot.services.stock_fields import SEPARATOR, numbered_template

FIELDS_HINT = (
    "Одна строка — одно поле: «<премиум-эмодзи> Название». Порядок строк тот же, что у частей "
    f"строки склада, разделённых «{SEPARATOR}». Например, для "
    f"«+79001234567{SEPARATOR}login{SEPARATOR}pass» нужны три строки."
)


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
        lines += [("Поля по порядку:", []), numbered_template(product.stock_fields)]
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

from typing import Any

from aiogram.types import Message

from shop_bot.db.models.catalog import Product
from shop_bot.handlers.admin.common import AdminInput, adm, finish_input, on_input, panel, section
from shop_bot.handlers.admin.product_inputs import product_name, stock_lines
from shop_bot.handlers.admin.product_texts import STOCK_HINT
from shop_bot.handlers.admin.products import item_panel
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.entities import dump_entities
from shop_bot.services.errors import Notice
from shop_bot.services.limits import text_problem
from shop_bot.services.pricing import parse_money
from shop_bot.services.render import Rendered, Rows

STEPS = ("name", "price", "desc", "photo", "stock")
PROMPTS = {
    "name": "Как называется товар? Пришлите название (до 64 символов), можно с премиум-эмодзи.",
    "price": "Сколько стоит? Пришлите цену в долларах, например 15 или 9.99.",
    "desc": "Пришлите описание товара. Форматирование и премиум-эмодзи сохранятся.",
    "photo": "Пришлите фото товара.",
    "stock": (
        f"Как выдавать товар?\n\nЕсли выдача автоматическая — пришлите склад. {STOCK_HINT}\n\n"
        "Если товар выдаёт менеджер — нажмите кнопку ниже."
    ),
}
SKIPPABLE = {"desc": "Пропустить ➡️", "photo": "Без фото ➡️"}


def _rows(step: str) -> Rows:
    rows: Rows = []
    if step in SKIPPABLE:
        rows.append([cb(SKIPPABLE[step], adm("wizard", "skip"))])
    if step == "stock":
        rows.append([cb("👤 Выдаёт менеджер вручную", adm("wizard", "manual"), "primary")])
    rows.append([cb("✖️ Отменить добавление", adm("products"), "danger")])
    return rows


async def ask_step(ctx: Ctx, draft: dict[str, Any], step: str) -> Rendered:
    draft["step"] = step
    await ctx.put(wizard=draft)
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": "wizard"})
    number = STEPS.index(step) + 1
    name = f"«{draft['name']}» · " if draft.get("name") else ""
    text = f"➕ Новый товар · {name}шаг {number} из {len(STEPS)}\n\n{PROMPTS[step]}"
    return panel(text, _rows(step))


def _next(step: str) -> str:
    return STEPS[STEPS.index(step) + 1]


async def _create(ctx: Ctx, draft: dict[str, Any], lines: list[str]) -> Rendered:
    count = len(await ctx.uow.catalog.products(only_active=False))
    product = await ctx.uow.generic.add(
        Product(
            name=draft["name"],
            name_entities=draft.get("name_entities", []),
            price_cents=draft["price"],
            description=draft.get("description", ""),
            entities=draft.get("entities", []),
            photo_file_id=draft.get("photo"),
            delivery="auto" if lines else "manual",
            sort=count + 1,
        )
    )
    if lines:
        await ctx.uow.catalog.add_stock(product.id, lines)
    await finish_input(ctx)
    await ctx.put(wizard=None)
    return await item_panel(ctx, product, note="✅ Товар добавлен и уже виден в каталоге.\n")


async def _draft(ctx: Ctx) -> dict[str, Any]:
    draft = await ctx.get("wizard")
    if not draft:
        raise Notice("Добавление товара прервано. Начните заново: «➕ Добавить товар».")
    return dict(draft)


@section("wizard")
async def wizard_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "start":
        return await ask_step(ctx, {}, "name")
    draft = await _draft(ctx)
    if data.action == "manual" and draft["step"] == "stock":
        return await _create(ctx, draft, [])
    if data.action == "skip" and draft["step"] in SKIPPABLE:
        return await ask_step(ctx, draft, _next(draft["step"]))
    return await ask_step(ctx, draft, draft["step"])


def _name(message: Message, draft: dict[str, Any]) -> None:
    draft["name"], draft["name_entities"] = product_name(message)


def _price(message: Message, draft: dict[str, Any]) -> None:
    try:
        draft["price"] = parse_money(message.text or "")
    except ValueError as error:
        raise Notice("Нужна цена в долларах, например 15 или 9.99.") from error


def _description(message: Message, draft: dict[str, Any]) -> None:
    text = message.text or message.caption or ""
    problem = text_problem(text, with_photo=True)
    if problem:
        raise Notice(problem)
    draft["description"] = text
    draft["entities"] = dump_entities(message.entities or message.caption_entities)


def _photo(message: Message, draft: dict[str, Any]) -> None:
    if not message.photo:
        raise Notice("Пришлите картинку как фото или нажмите «Без фото».")
    draft["photo"] = message.photo[-1].file_id


TAKE_STEP = {"name": _name, "price": _price, "desc": _description, "photo": _photo}


@on_input("wizard")
async def on_wizard(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    draft = await _draft(ctx)
    step = draft["step"]
    if step == "stock":
        await show(message, await _create(ctx, draft, await stock_lines(message, ctx)), ctx.bot)
        return
    TAKE_STEP[step](message, draft)
    await show(message, await ask_step(ctx, draft, _next(step)), ctx.bot)

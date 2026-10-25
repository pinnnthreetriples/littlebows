from shop_bot.db.models.catalog import Product
from shop_bot.handlers.admin.common import AdminInput, adm, home, panel, section, send_copy
from shop_bot.handlers.admin.product_fields import FIELD_ACTIONS, stock_text
from shop_bot.handlers.context import Ctx, open_view
from shop_bot.keyboards.builder import PLAIN, cb, nav_row
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.actions import STYLE_LABELS
from shop_bot.services.entities import (
    load_entities,
    shift_entities,
    utf16_len,
)
from shop_bot.services.errors import Notice
from shop_bot.services.limits import fit_caption
from shop_bot.services.money import money
from shop_bot.services.pagination import page_count, paginate
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.shop import LABELS, button_icon, button_name, label
from shop_bot.services.stock_fields import template_text

PER_PAGE = 8
STOCK_PER_PAGE = 5
DELIVERY = {"auto": "со склада", "manual": "вручную"}
STOCK_HINT = (
    "Каждая строка — одна выдача (ключ, код, ссылка, логин:пароль). "
    "Можно прислать текстом или .txt-файлом."
)
PROMPTS = {
    "name": (
        "Пришлите новое название товара (до 64 символов). Можно с премиум-эмодзи — "
        "в каталоге первое из них станет иконкой кнопки."
    ),
    "desc": "Пришлите описание одним сообщением. Форматирование и премиум-эмодзи сохранятся.",
    "photo": "Пришлите фото товара.",
    "price": "Пришлите цену в долларах, например 15 или 9.99.",
    "icon": "Пришлите один премиум-эмодзи для кнопки товара или «-», чтобы убрать иконку.",
    "stock": f"Пришлите единицы товара. {STOCK_HINT}",
    "fields": (
        "Пришлите шаблон одним сообщением. Вариант 1: одной строкой премиум-эмодзи по порядку "
        "частей строки склада — 📞🔒🛡🗓🤡. Вариант 2: по строке на поле — эмодзи и название, "
        "например «📞 Телефон». Полей должно быть столько же, сколько частей между «:»."
    ),
}


async def product_or_fail(ctx: Ctx, product_id: int) -> Product:
    product = await ctx.uow.catalog.product(product_id)
    if product is None:
        raise Notice("Товар не найден.")
    return product


def _list_label(product: Product, left: int) -> str:
    stock = f"склад {left}" if product.delivery == "auto" else "вручную"
    hidden = "🙈 " if not product.active else ""
    return f"{hidden}{button_name(product)} · {usd(product.price_cents)} · {stock}"


async def list_panel(ctx: Ctx, page_no: int) -> Rendered:
    products = await ctx.uow.catalog.products(only_active=False)
    stock = await ctx.uow.catalog.stock_counts()
    page = paginate(products, page_no, PER_PAGE)
    rows: Rows = [[cb("➕ Добавить товар", adm("wizard", "start"), "success")]]
    rows += [
        [cb(_list_label(p, stock.get(p.id, 0)), adm("products", "item", p.id), icon=button_icon(p))]
        for p in page.items
    ]
    if page.total > 1:
        rows.append(
            nav_row(
                page.number,
                page.total,
                adm("products", page=page.total if page.number == 1 else page.number - 1),
                adm("products", page=1 if page.number == page.total else page.number + 1),
            )
        )
    rows.append([cb("⬅️ В админку", home())])
    text = f"📦 Товары: {len(products)}. Нажмите на товар, чтобы изменить или удалить его."
    return panel(text if products else "📦 Товаров пока нет. Добавьте первый!", rows)


def _card_rows(product: Product, left: int) -> Rows:
    pid = product.id

    def a(action: str, value: str = "") -> str:
        return adm("products", action, pid, value=value)

    stock = f"📦 Склад: {left} шт." if product.delivery == "auto" else "📦 Склад"
    return [
        [cb("✏️ Название", a("ask", "name")), cb("💰 Цена", a("ask", "price"))],
        [cb("📝 Описание", a("ask", "desc")), cb("🖼 Фото", a("ask", "photo"))],
        [cb(stock, a("stock")), cb(f"🚚 Выдача: {DELIVERY[product.delivery]}", a("delivery"))],
        [cb("🎨 Цвет кнопки", a("color")), cb("😀 Иконка кнопки", a("ask", "icon"))],
        [cb("⬆️ Выше в каталоге", a("up")), cb("⬇️ Ниже", a("down"))],
        [
            cb("🙈 Скрыть" if product.active else "👁 Показать", a("toggle")),
            cb("🗑 Удалить", a("del"), "danger"),
        ],
        [cb("👁 Как видит покупатель", a("view"))],
        [cb("⬅️ К товарам", adm("products"))],
    ]


async def item_panel(ctx: Ctx, product: Product, note: str = "") -> Rendered:
    left = await ctx.uow.catalog.stock_left(product.id)
    delivery = (
        f"со склада, осталось {left} шт." if product.delivery == "auto" else "вручную менеджером"
    )
    lines = [
        product.name + ("" if product.active else " — 🙈 скрыт от покупателей"),
        f"Цена: {(await money(ctx.uow))(product.price_cents)}",
        f"Выдача: {delivery}",
        "",
        product.description or "Описания пока нет.",
    ]
    prefix = f"{note}\n" if note else ""
    text = fit_caption(prefix + "\n".join(lines), product.photo_file_id is not None)
    rendered = panel(text, _card_rows(product, left))
    rendered.entities = shift_entities(product.name_entities, utf16_len(prefix))
    rendered.photo = product.photo_file_id
    return rendered


def _stock_page(pid: int, value: str, total: int, number: int, step: int) -> str:
    """The stock screen's neighbouring page; the pager wraps around like the product list."""
    return adm("products", "stock", pid, page=(number - 1 + step) % total + 1, value=value)


async def stock_panel(ctx: Ctx, product: Product, from_card: bool, page_no: int = 1) -> Rendered:
    left = await ctx.uow.catalog.stock_left(product.id)
    total = page_count(left, STOCK_PER_PAGE)
    number = min(max(page_no, 1), total)
    first = (number - 1) * STOCK_PER_PAGE
    preview = await ctx.uow.catalog.stock_preview(product.id, STOCK_PER_PAGE, first)
    pid, value = product.id, "card" if from_card else ""
    rows: Rows = [
        [cb("➕ Добавить единицы", adm("products", "ask", pid, value=f"stock.{value}"), "success")],
        [cb("🧩 Шаблон полей", adm("products", "fields", pid, value=value))],
        [cb("🧹 Очистить склад", adm("products", "clearstock", pid, value=value), "danger")],
        [cb("⬅️ Назад", adm("products", "view" if from_card else "item", pid))],
    ]
    if total > 1:
        rows.insert(
            0,
            nav_row(
                number,
                total,
                _stock_page(pid, value, total, number, -1),
                _stock_page(pid, value, total, number, 1),
            ),
        )
    text, entities = stock_text(product, left, preview, first + 1)
    rendered = panel(text, rows)
    rendered.entities = entities
    return rendered


@section("products")
async def products_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "list":
        return await list_panel(ctx, data.page)
    product = await product_or_fail(ctx, data.item_id)
    handler = PRODUCT_ACTIONS.get(data.action)
    result = await handler(ctx, product, data) if handler else None
    if result is not None:
        return result
    await ctx.uow.flush()
    return await item_panel(ctx, product)


async def _toggle(_ctx: Ctx, product: Product, _data: AdmCb) -> None:
    product.active = not product.active


async def _delivery(ctx: Ctx, product: Product, _data: AdmCb) -> Rendered | None:
    if product.delivery == "manual" and not await ctx.uow.catalog.stock_left(product.id):
        return await _ask(ctx, product, AdmCb(section="products", action="ask", value="stock"))
    product.delivery = "manual" if product.delivery == "auto" else "auto"
    return None


async def _reorder(ctx: Ctx, product: Product, data: AdmCb) -> None:
    items = await ctx.uow.catalog.products(only_active=False)
    index = items.index(product)
    target = index + (-1 if data.action == "up" else 1)
    if 0 <= target < len(items):
        items[index], items[target] = items[target], items[index]
        for position, item in enumerate(items):
            item.sort = position


async def _confirm_delete(_ctx: Ctx, product: Product, data: AdmCb) -> Rendered:
    sure = [
        [cb("🗑 Да, удалить", adm("products", "delok", product.id, value=data.value), "danger")],
        [cb("Нет, оставить", adm("products", "view" if data.value else "item", product.id))],
    ]
    return panel(f"Удалить товар «{product.name}» вместе со складом? Это нельзя отменить.", sure)


async def _delete(ctx: Ctx, product: Product, data: AdmCb) -> Rendered:
    await ctx.uow.generic.delete(product)
    return await open_view(ctx, "catalog") if data.value else await list_panel(ctx, 1)


async def _color(_ctx: Ctx, product: Product, data: AdmCb) -> Rendered | None:
    if data.value:
        product.style = None if data.value == PLAIN else data.value
        return None
    rows = [
        [cb(label, adm("products", "color", product.id, value=key or PLAIN), key or PLAIN)]
        for key, label in STYLE_LABELS.items()
    ]
    back = [cb("⬅️ Назад", adm("products", "item", product.id))]
    return panel("Цвет кнопки товара в каталоге:", [*rows, back])


async def _view(ctx: Ctx, product: Product, _data: AdmCb) -> Rendered:
    await ctx.put(product_id=product.id)
    return await open_view(ctx, "product")


async def _stock(ctx: Ctx, product: Product, data: AdmCb) -> Rendered:
    return await stock_panel(ctx, product, from_card=data.value == "card", page_no=data.page)


async def _clear_stock(ctx: Ctx, product: Product, data: AdmCb) -> Rendered:
    await ctx.uow.catalog.clear_stock(product.id)
    return await stock_panel(ctx, product, from_card=data.value == "card")


async def _ask(ctx: Ctx, product: Product, data: AdmCb) -> Rendered:
    what, _, origin = data.value.partition(".")
    if what in LABELS:
        return await _ask_label(ctx, product, what, origin)
    if what not in PROMPTS:
        raise Notice("Неизвестное поле.")
    from_card = data.action == "cardask" or origin == "card"
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(
        admin_input={"kind": f"product_{what}", "product_id": product.id, "from_card": from_card}
    )
    if what in {"stock", "fields"}:
        back = adm("products", what, product.id, value="card" if from_card else "")
    else:
        back = adm("products", "view" if from_card else "item", product.id)
    prompt = panel(PROMPTS[what], [[cb("Отмена", back)]])
    await send_copy(ctx, prompt, _current_text(product, what))
    return prompt


async def _ask_label(ctx: Ctx, product: Product, key: str, origin: str) -> Rendered:
    await ctx.state.set_state(AdminInput.value)
    view = "buy" if origin == "buy" else "product"
    await ctx.put(
        product_id=product.id,
        admin_input={"kind": "product_label", "product_id": product.id, "label": key, "view": view},
    )
    prompt = panel(
        f"Пришлите подпись вместо «{LABELS[key]}», можно с премиум-эмодзи. "
        "Она изменится у всех товаров.",
        [[cb("Отмена", adm("products", "view", product.id))]],
    )
    text, entities = await label(ctx.uow, key)
    await send_copy(ctx, prompt, Rendered(text=text, entities=load_entities(entities)))
    return prompt


def _current_text(product: Product, what: str) -> Rendered | None:
    if what == "name":
        return Rendered(text=product.name, entities=load_entities(product.name_entities))
    if what == "fields" and product.stock_fields:
        text, entities = template_text(product.stock_fields)
        return Rendered(text=text, entities=entities)
    if what == "desc":
        return Rendered(text=product.description, entities=load_entities(product.entities))
    return None


PRODUCT_ACTIONS = {
    "view": _view,
    "color": _color,
    "ask": _ask,
    "cardask": _ask,
    "stock": _stock,
    "clearstock": _clear_stock,
    **FIELD_ACTIONS,
    "delivery": _delivery,
    "toggle": _toggle,
    "up": _reorder,
    "down": _reorder,
    "del": _confirm_delete,
    "delok": _delete,
}

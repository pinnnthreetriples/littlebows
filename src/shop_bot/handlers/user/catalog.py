from dataclasses import replace

from aiogram import Router
from aiogram.types import CallbackQuery, MessageEntity

from shop_bot.db.models.catalog import Product
from shop_bot.handlers.context import Ctx, make_ctx, run, view
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.keyboards.callbacks import (
    AdmCb,
    EditCb,
    ItemCb,
    NavCb,
    PageCb,
    ProductCb,
    SysCb,
    VideoCb,
)
from shop_bot.services.entities import load_entities, prepend_plain, shift_entities, utf16_len
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, product_text, t
from shop_bot.services.live_screen import SLOTS, take_over
from shop_bot.services.pagination import paginate
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import compose
from shop_bot.services.shop import button_icon, button_name, label

SOLD_OUT = mark("нет в наличии")
WATCH_VIDEO = mark("🎬 Смотреть видео")
NO_VIDEO = mark("Видео пока нет.")


def item_label(product: Product, left: int) -> str:
    label = f"{button_name(product)} — {usd(product.price_cents)}"
    return f"{label} · {t(SOLD_OUT)}" if product.delivery == "auto" and not left else label


@view("catalog")
async def catalog_view(ctx: Ctx) -> Rendered:
    # File products (scripts) are sold from their own screens, not from the catalog.
    products = [p for p in await ctx.uow.catalog.products() if p.delivery != "file"]
    stock = await ctx.uow.catalog.stock_counts()
    per_page = await ctx.uow.settings.get_int("per_page")
    page = paginate(products, int(await ctx.get("page", 1) or 1), per_page)
    rows: Rows = [
        [
            cb(
                item_label(p, stock.get(p.id, 0)),
                ProductCb(product_id=p.id).pack(),
                p.style,
                button_icon(p),
                look="items",
            )
        ]
        for p in page.items
    ]
    if page.total > 1:
        prev_page = page.total if page.number == 1 else page.number - 1
        next_page = 1 if page.number == page.total else page.number + 1
        rows.append(
            nav_row(
                page.number,
                page.total,
                PageCb(page=prev_page).pack(),
                PageCb(page=next_page).pack(),
            )
        )
    if ctx.edit_mode:
        rows.append(
            [cb("➕ Добавить товар", AdmCb(section="wizard", action="start").pack(), "success")]
        )
    tail = "" if products else t("Товаров пока нет.")
    return await compose(ctx.uow, "catalog", slots={"items": rows}, tail=tail, admin=ctx.edit_mode)


async def current_product(ctx: Ctx) -> Product:
    product_id = ctx.arg or int(await ctx.get("product_id", 0) or 0)
    product = await ctx.uow.catalog.product(product_id)
    if product is None or (not product.active and not ctx.edit_mode):
        raise Notice(t("Товар не найден. Откройте каталог заново."))
    return product


async def card_head(ctx: Ctx, product: Product) -> tuple[str, list[MessageEntity]]:
    caption, caption_entities = await label(ctx.uow, "price_label")
    name, name_entities = product_text(product, "name")
    lines = [name, f"{caption} {usd(product.price_cents)}"]
    if product.delivery == "auto":
        left = await ctx.uow.catalog.stock_left(product.id)
        lines.append(t("В наличии: {left} шт.", left=left) if left else t("Сейчас нет в наличии"))
    if not product.active:
        lines.append("🙈 Скрыт от покупателей")
    entities = shift_entities(name_entities, 0)
    entities += shift_entities(caption_entities, utf16_len(name) + 1)
    return "\n".join(lines), entities


@view("product", "back_product")
async def product_view(ctx: Ctx) -> Rendered:
    product = await current_product(ctx)
    await ctx.put(product_id=product.id)
    head, head_entities = await card_head(ctx, product)
    description, raw = product_text(product, "desc")
    text, entities = prepend_plain(head, description, load_entities(raw))
    body = (text, head_entities + entities)
    rendered = await compose(
        ctx.uow,
        "product",
        arg=product.id,
        body=body,
        photo=product.photo_file_id,
        own_photo=True,
        admin=ctx.edit_mode,
        admin_rows=await product_admin_rows(ctx, product) if ctx.edit_mode else None,
    )
    if product.video_file_id:
        _add_video(rendered, product.id)
    back = await ctx.get("back_screen")
    if back:
        _return_to(rendered, SysCb(name="catalog", arg=product.id).pack(), NavCb(key=back).pack())
    return rendered


def _return_to(rendered: Rendered, old: str, new: str) -> None:
    """A card opened from a screen button: its «Назад» goes back to that screen."""
    rendered.rows = [
        [replace(b, callback=new) if b.callback == old else b for b in row] for row in rendered.rows
    ]


def _add_video(rendered: Rendered, product_id: int) -> None:
    """«Смотреть видео» goes right above «Купить», or last when the card has no such button."""
    buy = SysCb(name="buy", arg=product_id).pack()
    row = [cb(t(WATCH_VIDEO), VideoCb(product_id=product_id).pack(), "primary")]
    at = next(
        (i for i, r in enumerate(rendered.rows) if any(b.callback == buy for b in r)),
        len(rendered.rows),
    )
    rendered.rows.insert(at, row)


async def product_admin_rows(ctx: Ctx, product: Product) -> Rows:
    def a(action: str, value: str = "") -> str:
        return AdmCb(section="products", action=action, item_id=product.id, value=value).pack()

    screen = await ctx.uow.screens.get("product")
    buttons = EditCb(action="buttons", screen_id=screen.id if screen else 0).pack()
    stock = cb(f"📦 Склад: {await ctx.uow.catalog.stock_left(product.id)}", a("stock", "card"))
    if product.delivery == "file":
        stock = cb("📎 Заменить файл", a("cardask", "file"))
    return [
        [cb("✏️ Название", a("cardask", "name")), cb("📝 Описание", a("cardask", "desc"))],
        [cb("🖼 Фото", a("cardask", "photo")), cb("💰 Цена", a("cardask", "price"))],
        [cb("🏷 Подпись цены (у всех товаров)", a("cardask", "price_label"))],
        [stock, cb("🔘 Кнопки", buttons)],
        [cb("🗑 Удалить товар", a("del", "card"), "danger"), cb("⚙️ Весь товар", a("item"))],
    ]


async def on_page(query: CallbackQuery, callback_data: PageCb, **data: object) -> None:
    ctx = make_ctx(query, data)
    await ctx.put(page=callback_data.page)
    await run(query, ctx, "catalog")


async def on_product(query: CallbackQuery, callback_data: ProductCb, **data: object) -> None:
    ctx = make_ctx(query, data)
    await ctx.put(product_id=callback_data.product_id, back_screen=None)
    await run(query, ctx, "product")


async def on_item(query: CallbackQuery, callback_data: ItemCb, **data: object) -> None:
    ctx = make_ctx(query, data)
    await ctx.put(product_id=callback_data.product_id, back_screen=callback_data.back or None)
    await run(query, ctx, "product")


async def on_video(query: CallbackQuery, callback_data: VideoCb, **data: object) -> None:
    """Sent under the card, so the card and its «Купить» stay in place. The video belongs to the
    card: the next screen («Назад», «Купить») removes it, a second press replaces it."""
    ctx = make_ctx(query, data)
    product = await ctx.uow.catalog.product(callback_data.product_id)
    if product is None or not product.video_file_id or (not product.active and not ctx.edit_mode):
        await query.answer(t(NO_VIDEO), show_alert=True)
        return
    await query.answer()
    if query.message is not None:
        await take_over(ctx.bot, ctx.user_id, query.message.message_id)
    video = await ctx.bot.send_video(ctx.user_id, product.video_file_id, supports_streaming=True)
    await SLOTS.add(ctx.user_id, video.message_id)


def register(router: Router) -> None:
    router.callback_query.register(on_page, PageCb.filter())
    router.callback_query.register(on_product, ProductCb.filter())
    router.callback_query.register(on_item, ItemCb.filter())
    router.callback_query.register(on_video, VideoCb.filter())

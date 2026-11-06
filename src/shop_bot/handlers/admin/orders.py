from shop_bot.db.models.shop import Order
from shop_bot.handlers.admin.common import adm, home, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.notify import order_actions, order_text
from shop_bot.services.pagination import page_count
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows

PER_PAGE = 10
STATUS_MARKS = {"delivered": "✅", "done": "✅", "cancelled": "↩️"}


def _row(order: Order) -> list:
    mark = f"{STATUS_MARKS[order.status]} " if order.status in STATUS_MARKS else ""
    label = f"{mark}№{order.id} · {order.product_name} · {usd(order.total_cents)}"
    return [cb(label, adm("orders", "item", order.id))]


async def list_panel(ctx: Ctx, page_no: int = 1) -> Rendered:
    total = await ctx.uow.orders.count_in(())
    pages = page_count(total, PER_PAGE)
    page = min(max(page_no, 1), pages)
    items = await ctx.uow.orders.by_status((), PER_PAGE, (page - 1) * PER_PAGE)
    rows: Rows = [_row(o) for o in items]
    if pages > 1:
        prev_cb = adm("orders", page=max(1, page - 1))
        next_cb = adm("orders", page=min(pages, page + 1))
        rows.append(nav_row(page, pages, prev_cb, next_cb))
    rows.append([cb("⬅️ Назад", home())])
    return panel(f"🗂 Последние заказы: {total}", rows)


async def item_panel(ctx: Ctx, order: Order) -> Rendered:
    rows = order_actions(order)
    rows.append([cb("⬅️ К заказам", adm("orders"))])
    return panel(await order_text(ctx.uow, order), rows)


@section("orders")
async def orders_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "list":
        return await list_panel(ctx, data.page)
    order = await ctx.uow.orders.get(data.item_id)
    if order is None:
        raise Notice("Заказ не найден.")
    return await item_panel(ctx, order)

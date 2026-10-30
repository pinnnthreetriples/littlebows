from shop_bot.db.models.shop import Order
from shop_bot.handlers.admin.common import adm, home, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark
from shop_bot.services.notify import order_actions, order_text, to_client
from shop_bot.services.pagination import page_count
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.shop import mark_done, refund

TABS = {
    "wait": ("🕓 Ждут выдачи", ("pending",)),
    "all": ("🗂 Последние", ()),
}
PER_PAGE = 10
DELIVERED_WARNING = (
    "⚠️ Товар уже выдан покупателю, забрать его обратно нельзя. После отмены он пропадёт "
    "из истории заказов, но покупатель мог его сохранить."
)
STATUS_MARKS = {"pending": "🕓", "delivered": "✅", "done": "✅", "cancelled": "↩️"}


def _row(order: Order) -> list:
    mark = STATUS_MARKS.get(order.status, "")
    label = f"{mark} №{order.id} · {order.product_name} · {usd(order.total_cents)}"
    return [cb(label, adm("orders", "item", order.id))]


async def list_panel(ctx: Ctx, tab: str, page_no: int = 1) -> Rendered:
    tab = tab if tab in TABS else "wait"
    title, statuses = TABS[tab]
    total = await ctx.uow.orders.count_in(statuses)
    pages = page_count(total, PER_PAGE)
    page = min(max(page_no, 1), pages)
    # Orders waiting for the manager come oldest first: those are the most urgent.
    items = await ctx.uow.orders.by_status(
        statuses, PER_PAGE, (page - 1) * PER_PAGE, oldest_first=tab == "wait"
    )
    rows: Rows = [[cb(label, adm("orders", value=key)) for key, (label, _) in TABS.items()]]
    rows += [_row(o) for o in items]
    if pages > 1:
        prev_cb = adm("orders", page=max(1, page - 1), value=tab)
        next_cb = adm("orders", page=min(pages, page + 1), value=tab)
        rows.append(nav_row(page, pages, prev_cb, next_cb))
    rows.append([cb("⬅️ Назад", home())])
    return panel(f"{title}: {total}", rows)


async def item_panel(ctx: Ctx, order: Order) -> Rendered:
    rows = order_actions(order)
    rows.append([cb("⬅️ К заказам", adm("orders"))])
    return panel(await order_text(ctx.uow, order), rows)


async def _done(ctx: Ctx, order: Order) -> None:
    if not await mark_done(ctx.uow, order):
        raise Notice("Этот заказ уже обработан.")
    done = mark("✅ Заказ №{id} выполнен. Спасибо за покупку!")
    await to_client(ctx.bot, ctx.uow, order.user_id, done, id=order.id)


async def _refund(ctx: Ctx, order: Order) -> None:
    if not await refund(ctx.uow, order):
        raise Notice("Деньги по этому заказу уже возвращены.")
    await to_client(
        ctx.bot,
        ctx.uow,
        order.user_id,
        "Заказ №{id} отменён, {amount} вернулись на ваш баланс.",
        id=order.id,
        amount=usd(order.total_cents),
    )


@section("orders")
async def orders_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "list":
        return await list_panel(ctx, data.value or "wait", data.page)
    order = await ctx.uow.orders.get(data.item_id)
    if order is None:
        raise Notice("Заказ не найден.")
    if data.action == "done":
        await _done(ctx, order)
    elif data.action == "refund":
        sure = [
            [cb("Да, вернуть деньги", adm("orders", "refundok", order.id), "danger")],
            [cb("Нет", adm("orders", "item", order.id))],
        ]
        question = f"Отменить заказ №{order.id} и вернуть {usd(order.total_cents)}?"
        return panel(f"{question}\n\n{DELIVERED_WARNING}" if order.content else question, sure)
    elif data.action == "refundok":
        await _refund(ctx, order)
    return await item_panel(ctx, order)

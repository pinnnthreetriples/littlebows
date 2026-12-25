from shop_bot.handlers.admin.admin_lists import PER_PAGE, order_cb, pager, slice_of
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.delivery_list import STATES
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.video_delivery_admin import problem_count
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.render import BtnSpec, Rendered, Rows


@section("video_delivery")
async def delivery_panel(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action in ("sent", "retry"):
        confirmation = await _resolve(ctx, data)
        if confirmation is not None:
            return confirmation
    rows: Rows = []
    text = ["🎬 Видео › Доставка"]
    counts = await ctx.uow.deliveries.summary()
    text.append(
        f"Ожидают: {counts.get('pending', 0)} · отправляются: {counts.get('sending', 0)} · "
        f"требуют проверки: {counts.get('uncertain', 0)} · отправлены: {counts.get('sent', 0)}"
    )
    rows += [
        _state_buttons(counts, ("sent", "pending")),
        _state_buttons(counts, ("sending", "uncertain")),
    ]
    where = slice_of(await problem_count(ctx.uow.session), data.page)
    problems = await ctx.uow.deliveries.problems(offset=where.offset, limit=PER_PAGE)
    opened: set[int] = set()
    for row in problems:
        order = await ctx.uow.orders.get(row.order_id)
        buyer = order.user_id if order else "?"
        text.append(
            f"№{row.id}, заказ №{row.order_id}, покупатель {buyer}: "
            f"{row.status}, попыток {row.attempts}.\n{row.last_error[:180]}"
        )
        if row.status == "uncertain":
            rows.append(
                [
                    cb(f"№{row.id}: отправлено", adm("video_delivery", "sent", row.id)),
                    cb("Повторить", adm("video_delivery", "retry", row.id)),
                ]
            )
        elif row.order_id not in opened:  # its actions are on the order's card
            opened.add(row.order_id)
            card = order_cb(row.order_id, 1, "delivery_list", "pending")
            rows.append([cb(f"📦 Заказ №{row.order_id}", card)])
    rows += pager(lambda n: adm("video_delivery", page=n), where)
    refresh = cb("Обновить", adm("video_delivery", page=where.page))
    rows.append([refresh, cb("Назад", adm("videos"))])
    return panel("\n".join(text), rows)


def _state_buttons(counts: dict[str, int], states: tuple[str, ...]) -> list[BtnSpec]:
    """The counters are buttons: each opens the list of people in that state."""
    return [
        cb(f"{STATES[s][0]} · {counts.get(s, 0)}", adm("delivery_list", "list", 0, 1, s))
        for s in states
    ]


async def _resolve(ctx: Ctx, data: AdmCb) -> Rendered | None:
    row = await ctx.uow.deliveries.get(data.item_id)
    if row is None:
        raise Notice("Отправка не найдена.")
    if data.value != "confirm":
        return panel(
            "Уточните у покупателя, получил ли он видео. «Отправлено» завершает выдачу. "
            "«Повторить» может создать дубль при копировании старого поста.",
            [
                [cb("Подтвердить", adm("video_delivery", data.action, row.id, value="confirm"))],
                [cb("Отмена", adm("video_delivery"))],
            ],
        )
    status = "sent" if data.action == "sent" else "pending"
    resolved = await ctx.uow.deliveries.resolve(row.id, status, utc_now())
    if not resolved:
        raise Notice("Заказ отменён или состояние отправки уже изменилось.")
    await ctx.uow.deliveries.complete(row.order_id)
    action = "delivery_sent" if status == "sent" else "delivery_retry"
    admin_journal.note(ctx.uow, ctx.user_id, action, f"заказ №{row.order_id}, 1 видео")
    await ctx.uow.commit()
    return None

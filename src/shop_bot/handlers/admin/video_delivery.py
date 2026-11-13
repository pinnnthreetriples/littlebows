from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.delivery_list import STATES
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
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
    page = max(1, data.page)
    problems = await ctx.uow.deliveries.problems(offset=(page - 1) * 10, limit=10)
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
    rows.append(
        [
            cb("←", adm("video_delivery", page=max(1, page - 1))),
            cb("→", adm("video_delivery", page=page + 1)),
        ]
    )
    rows.append([cb("Обновить", adm("video_delivery", page=page)), cb("Назад", adm("videos"))])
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
    await ctx.uow.commit()
    return None

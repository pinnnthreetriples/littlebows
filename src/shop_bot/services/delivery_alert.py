"""What the admins are told about an order whose videos do not go out: who, how far it got, why,
and what (if anything) they have to do. One message per order, with a button to the order."""

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_delivery_admin import progress
from shop_bot.repos.video_history import UNKNOWN_OUTCOME
from shop_bot.services.notify import who
from shop_bot.services.render import Rows

SHOWN = 5
ERROR_SHOWN = 150
PARKED = (
    "🚫 Покупатель заблокировал бота. Остальные видео ждут и уйдут сами, как только он "
    "вернётся. Делать ничего не нужно."
)


def reason(row: VideoDelivery) -> str:
    error = row.last_error.removeprefix(UNKNOWN_OUTCOME)[:ERROR_SHOWN]
    if row.status != "uncertain":
        return f"⏳ Видео №{row.id}: бот повторяет отправку сам.\n{error}"
    if row.last_error.startswith(UNKNOWN_OUTCOME):
        return (
            f"⚠️ Видео №{row.id}: неизвестно, дошло ли оно. Остальные видео отправляются. "
            f"Спросите покупателя и отметьте в заказе.\n{error}"
        )
    return (
        f"⚠️ Видео №{row.id} не отправляется, нужно ваше решение. Остальные видео "
        f"отправляются.\n{error}"
    )


async def describe(uow: Uow, order_id: int, rows: list[VideoDelivery]) -> tuple[str, Rows]:
    order = await uow.orders.get(order_id)
    buyer = await uow.users.get(order.user_id) if order else None
    sent, total = await progress(uow.session, order_id)
    name = await who(uow, order.user_id) if order else "покупатель не найден"
    lines = [f"⚠️ Доставка видео · заказ №{order_id}", f"👤 {name} · отправлено {sent} из {total}"]
    if buyer is not None and buyer.blocked:
        lines += ["", PARKED]
    else:
        lines += ["", *(reason(row) for row in rows[:SHOWN])]
        if len(rows) > SHOWN:
            lines.append(f"…и ещё {len(rows) - SHOWN}")
    card = AdmCb(section="order", action="card", item_id=order_id, value="delivery_list|uncertain")
    return "\n".join(lines), [[cb("📦 Открыть заказ", card.pack())]]

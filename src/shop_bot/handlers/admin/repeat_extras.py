"""«⚙️ Дополнительно»: the previous message, the last day and the name of a broadcast."""

from shop_bot.db.models.repeat import RepeatBroadcast
from shop_bot.handlers.admin.common import panel
from shop_bot.handlers.admin.repeat_common import Handler, ask, draft_note, footer, go, head
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.render import Rendered
from shop_bot.services.repeat import describe


async def extras_panel(_ctx: Ctx, broadcast: RepeatBroadcast) -> Rendered:
    text = head(broadcast, 3, "Дополнительно") + draft_note(broadcast)
    text += "\n".join(describe.extras(broadcast))
    bid = broadcast.id
    keep = "✅ да" if broadcast.delete_previous else "▫️ нет"
    until = f"{broadcast.until_date:%d.%m.%Y}" if broadcast.until_date else "без даты"
    rows = [
        [cb(f"🗑 Удалять прошлое сообщение: {keep}", go("keep", bid))],
        [cb(f"📅 Остановить после даты: {until}", go("until", bid))],
        [cb(f"✏️ Название: {broadcast.title}", go("title", bid))],
        *footer(broadcast, 3, go("item", bid)),
    ]
    return panel(text, rows)


async def _extras(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    return await extras_panel(ctx, broadcast)


async def _keep(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    broadcast.delete_previous = not broadcast.delete_previous
    screen = await extras_panel(ctx, broadcast)
    screen.toast = "Прошлое удаляется" if broadcast.delete_previous else "Прошлое остаётся в чате"
    return screen


async def _until(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    now = f"{broadcast.until_date:%d.%m.%Y}" if broadcast.until_date else "не задана"
    prompt = (
        f"До какого дня шлём? Сейчас: {now}.\n\n"
        "Напишите дату, например: 31.12.2026. Этот день ещё считается, после него рассылка "
        "выключится сама. «-» — без даты, идёт, пока её не выключат."
    )
    return await ask(ctx, "repeat_until", prompt, go("extras", broadcast.id), item_id=broadcast.id)


async def _title(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    prompt = (
        f"Название рассылки для вас, клиенты его не видят. Сейчас: {broadcast.title}.\n\n"
        "Напишите, например: Акция выходного дня."
    )
    return await ask(ctx, "repeat_title", prompt, go("extras", broadcast.id), item_id=broadcast.id)


ACTIONS: dict[str, Handler] = {
    "extras": _extras,
    "keep": _keep,
    "until": _until,
    "title": _title,
}

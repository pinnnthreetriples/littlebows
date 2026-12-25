"""«📦 Заказ»: one order of videos, opened from a list of recipients (the stats and the delivery
screens share it): who, why, and each video with its link and delivery. Signs instead of words,
spaces instead of dots; the client's id is never shown."""

from collections.abc import Callable
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.admin_lists import (
    GONE,
    parent_cb,
    pay_text,
    person,
    prize_text,
    source_icon,
    when,
)
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import OrderCard, VideoItem
from shop_bot.repos.video_delivery_admin import hurry, uncertain_ids
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.render import Rendered, Rows

# Telegram takes 4096 characters; what is left after the head is shared by the videos.
TEXT_LIMIT = 3900
ERROR_SHOWN = 180
# The state of a video's delivery: its sign and what the sign means (the legend lists them).
STATES = {
    "sent": ("✅", "отправлено"),
    "pending": ("⏳", "ожидает"),
    "sending": ("📤", "отправляется"),
    "uncertain": ("⚠️", "нужна проверка"),
    "cancelled": ("🚫", "отменено"),
}
# The questions asked before the videos that wait for a check are settled, all at once.
CONFIRMS = {
    "sent": "Отметить видео «на проверке» как дошедшие? Покупателю они больше не отправятся.",
    "retry": "Отправить видео «на проверке» ещё раз? Если они уже дошли, покупатель получит дубль.",
}
SENT_NOTE = "Время отправки приблизительное: так записано начало отправки."


def _purchase(card: OrderCard) -> str:
    return f"{source_icon('video')} {pay_text(card.pay) if card.pay else 'оплата не найдена'}"


def _prize(card: OrderCard) -> str:
    play = card.play
    if play is None:
        return f"{source_icon('game')} запись об игре не найдена"
    kind = "🆓" if play.free else "🎟"
    prize = prize_text(play.videos, play.tries, play.prize)
    return f"{source_icon('game')} {play.game or '—'} {kind} {prize}"


# Why the person got the videos, by the order's source, with the details the data still holds.
REASONS: dict[str, Callable[[OrderCard], str]] = {
    "video": _purchase,
    "game": _prize,
    "gift": lambda _card: source_icon("gift"),
    "shop": lambda _card: f"{source_icon('shop')} ручной заказ",
    "premium": lambda _card: f"{source_icon('premium')} премиум-выпуск",
}


def reason_line(card: OrderCard) -> str:
    explain = REASONS.get(card.source or "")
    return explain(card) if explain else f"{source_icon(None)} причина неизвестна"


def item_block(item: VideoItem, tz: ZoneInfo) -> str:
    """A video: its number, the sign of its state, when (or how many tries); then the link
    (or what is left of it) and the last error."""
    head = [f"№{item.link_id}" if item.link_id else GONE]
    if item.status:
        head.append(STATES.get(item.status, (item.status, ""))[0])
        if item.status == "sent" and item.at:
            head.append(when(item.at, tz))
        elif item.attempts:
            head.append(f"🔁 {item.attempts}")
    lines = [" ".join(head), f"🔗 {item.url}"]
    if item.error and item.status != "sent":
        lines.append(f"❗ {item.error[:ERROR_SHOWN]}")
    return "\n".join(lines)


def legend_of(items: list[VideoItem]) -> str:
    """One line that says what the signs on the screen mean: only the states that occur."""
    known = [state for state in STATES if any(i.status == state for i in items)]
    return " ".join(f"{STATES[state][0]} {STATES[state][1]}" for state in known)


def foot_of(items: list[VideoItem]) -> str:
    sent = SENT_NOTE if any(i.status == "sent" for i in items) else ""
    return "\n".join(part for part in (legend_of(items), sent) if part)


def card_text(card: OrderCard, tz: ZoneInfo) -> str:
    """The whole screen, never longer than `TEXT_LIMIT`: videos that do not fit are counted."""
    head = [
        f"📦 Заказ №{card.order_id}",
        f"👤 {person(card.who)} {when(card.at, tz)}",
        "",
        reason_line(card),
    ]
    # Videos that need attention come first; the rest keep the order of the order.
    items = sorted(card.items, key=lambda i: i.status in (None, "sent"))
    foot = foot_of(items)
    lines = [*head, f"🎬 Видео: {len(items)}"]
    used = sum(len(line) + 1 for line in lines) + len(foot) + 40
    shown = 0
    for item in items:
        block = item_block(item, tz)
        if used + len(block) + 2 > TEXT_LIMIT:
            break
        lines += ["", block] if shown else [block]
        used += len(block) + 2
        shown += 1
    if shown < len(items):
        lines += ["", f"…ещё {len(items) - shown}"]
    return "\n".join([*lines, *(["", foot] if foot else [])])[:TEXT_LIMIT]


@section("order")
async def order_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action in CONFIRMS:
        return _confirm(data)
    if data.action in ("sent_ok", "retry_ok", "now"):
        await _act(ctx, data)
    card = await ctx.uow.order_cards.card(data.item_id)
    if card is None:
        raise Notice("Заказ не найден.")
    rows = [*action_rows(card, data), [cb("⬅️ Назад", parent_cb(data.value, data.page))]]
    return panel(card_text(card, ctx.config.tz), rows)


def action_rows(card: OrderCard, data: AdmCb) -> Rows:
    """What an admin can do about the videos that did not go out; nothing when all is well."""

    def act(action: str) -> str:
        return adm("order", action, card.order_id, data.page, data.value)

    rows: Rows = []
    unsure = sum(1 for item in card.items if item.status == "uncertain")
    if unsure:
        rows.append(
            [cb(f"✅ Дошло · {unsure}", act("sent")), cb(f"🔁 Повторить · {unsure}", act("retry"))]
        )
    if any(item.status == "pending" and item.error for item in card.items):
        rows.append([cb("▶️ Отправить сейчас", act("now"))])
    return rows


def _confirm(data: AdmCb) -> Rendered:
    def act(action: str) -> str:
        return adm("order", action, data.item_id, data.page, data.value)

    return panel(
        CONFIRMS[data.action],
        [[cb("Подтвердить", act(f"{data.action}_ok"))], [cb("Отмена", act("card"))]],
    )


async def _act(ctx: Ctx, data: AdmCb) -> None:
    now, session = utc_now(), ctx.uow.session
    if data.action == "now":
        done = await hurry(session, data.item_id, now)
    else:
        status = "sent" if data.action == "sent_ok" else "pending"
        done = 0
        for item_id in await uncertain_ids(session, data.item_id):
            done += await ctx.uow.deliveries.resolve(item_id, status, now)
        await ctx.uow.deliveries.complete(data.item_id)
    if done:
        action = "delivery_sent" if data.action == "sent_ok" else "delivery_retry"
        admin_journal.note(ctx.uow, ctx.user_id, action, f"заказ №{data.item_id}, {done} видео")
    await ctx.uow.commit()

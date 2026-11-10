"""«📦 Заказ»: one order of videos, opened from a list of recipients (the stats and the delivery
screens share it): who, why, and each video with its link and delivery."""

from collections.abc import Callable
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.admin_lists import name_of, parent_cb, pay_text, prize_text, stamp
from shop_bot.handlers.admin.common import panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import OrderCard, VideoItem
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered

# Telegram takes 4096 characters; what is left after the head is shared by the videos.
TEXT_LIMIT = 3900
ERROR_SHOWN = 180
STATES = {
    "sent": "отправлено",
    "pending": "ожидает",
    "sending": "отправляется",
    "uncertain": "нужна проверка",
    "cancelled": "отменено",
}
SENT_NOTE = "Время отправки приблизительное: так записано начало отправки."


def _purchase(card: OrderCard) -> list[str]:
    return ["🛒 Покупка", pay_text(card.pay) if card.pay else "оплата не найдена"]


def _prize(card: OrderCard) -> list[str]:
    play = card.play
    if play is None:
        return ["🎮 Приз игры", "запись об игре не найдена"]
    kind = "🆓 бесплатная попытка" if play.free else "🎟 попытка (не бесплатная)"
    prize = prize_text(play.videos, play.tries, play.prize)
    return [f"🎮 Приз игры «{play.game or '—'}»", kind, f"Приз: {prize}"]


# Why the person got the videos, by the order's source, with the details the data still holds.
REASONS: dict[str, Callable[[OrderCard], list[str]]] = {
    "video": _purchase,
    "game": _prize,
    "gift": lambda _card: ["🎁 Подарок админа"],
    "shop": lambda _card: ["Ручной заказ"],
}


def reason_lines(card: OrderCard) -> list[str]:
    explain = REASONS.get(card.source or "")
    return explain(card) if explain else ["Причина неизвестна"]


def item_block(item: VideoItem, tz: ZoneInfo) -> str:
    """A video: its number and state, then the link (or what is left of it)."""
    number = f"№{item.link_id}" if item.link_id else "видео удалено из архива"
    state = []
    if item.status:
        state.append(STATES.get(item.status, item.status))
        if item.status == "sent" and item.at:
            state.append(stamp(item.at, tz))
        elif item.attempts:
            state.append(f"попыток {item.attempts}")
    lines = [" · ".join([number, *state]), item.url]
    if item.error and item.status != "sent":
        lines.append(item.error[:ERROR_SHOWN])
    return "\n".join(lines)


def card_text(card: OrderCard, tz: ZoneInfo) -> str:
    """The whole screen, never longer than `TEXT_LIMIT`: videos that do not fit are counted."""
    head = [
        f"📦 Заказ №{card.order_id}",
        f"{name_of(card.who)} · {stamp(card.at, tz)}",
        "",
        *reason_lines(card),
        "",
    ]
    # Videos that need attention come first; the rest keep the order of the order.
    items = sorted(card.items, key=lambda i: i.status in (None, "sent"))
    foot = SENT_NOTE if any(i.status == "sent" for i in items) else ""
    lines = [*head, f"Видео: {len(items)}"]
    used = sum(len(line) + 1 for line in lines) + len(foot) + 40
    shown = 0
    for item in items:
        block = item_block(item, tz)
        if used + len(block) + 2 > TEXT_LIMIT:
            break
        lines += ["", block]
        used += len(block) + 2
        shown += 1
    if shown < len(items):
        lines += ["", f"…ещё {len(items) - shown}"]
    return "\n".join([*lines, *(["", foot] if foot else [])])[:TEXT_LIMIT]


@section("order")
async def order_section(ctx: Ctx, data: AdmCb) -> Rendered:
    card = await ctx.uow.order_cards.card(data.item_id)
    if card is None:
        raise Notice("Заказ не найден.")
    rows = [[cb("⬅️ Назад", parent_cb(data.value, data.page))]]
    return panel(card_text(card, ctx.config.tz), rows)

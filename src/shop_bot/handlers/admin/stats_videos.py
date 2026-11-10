"""«🎬 Видео» of the statistics: who got videos in the period, by person (an order is a line),
with the reason and the numbers of the videos. A line opens the order."""

from datetime import UTC, datetime

from shop_bot.handlers.admin.admin_lists import (
    PER_PAGE,
    Nav,
    choice_row,
    numbered,
    order_buttons,
    parse,
    period_in,
    recipient_line,
    slice_of,
    stats_list,
)
from shop_bot.handlers.admin.common import adm, section
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.admin.stats import PERIODS, since_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.render import Rendered

SECTION = "st_vid"
FILTERS = {"a": "Все", "b": "🛒 Покупки", "p": "🎮 Призы", "g": "🎁 Подарки"}
SOURCES = {"a": None, "b": "video", "p": "game", "g": "gift"}
GIFT_NOTE = "Подарки админа отправляются сразу и в очереди доставки не бывают."


def value_of(period: str, kind: str) -> str:
    return f"{period}.{kind}"


@section(SECTION)
async def videos_section(ctx: Ctx, data: AdmCb) -> Rendered:
    code, kind = parse(data.value, "today", "a")
    period, kind = period_in(code), kind if kind in FILTERS else "a"
    since = since_of(period, datetime.now(UTC), ctx.config.tz)
    lists = ctx.uow.order_lists
    totals = await lists.issued_totals(since, SOURCES[kind])
    where = slice_of(totals.rows, data.page)
    rows = await lists.issued(since, SOURCES[kind], PER_PAGE, where.offset)
    people = f"{totals.people} {plural(totals.people, 'получатель', 'получателя', 'получателей')}"
    head = f"🎬 Выдано видео · {PERIODS[period]}\n{totals.items} видео · {people}"
    body = numbered([recipient_line(row, ctx.config.tz) for row in rows], where.offset)
    tools = [
        choice_row(lambda k: adm(SECTION, "list", 0, 1, value_of(period, k)), FILTERS, kind),
        *order_buttons(rows, where, SECTION, value_of(period, kind)),
    ]
    return stats_list(
        head,
        body,
        tools,
        Nav(
            where,
            period,
            lambda n: adm(SECTION, "list", 0, n, value_of(period, kind)),
            lambda p: adm(SECTION, "list", 0, 1, value_of(p, kind)),
        ),
        note=GIFT_NOTE if kind in ("a", "g") else "",
    )

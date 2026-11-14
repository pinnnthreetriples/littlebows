"""«🚚 Доставка видео» by person: who waits for (or got) videos in one state of the queue. One
line is one order, written as in the statistics of the videos («💵 🎬 №589 👤 @ник 🕐 14.11 12:44»);
a line opens the order. Gifts of the admin are not here: they have no queue."""

from shop_bot.handlers.admin.admin_lists import (
    EMPTY_QUEUE,
    PER_PAGE,
    linked_panel,
    links_base,
    numbered_links,
    order_buttons,
    pager,
    screen_text,
    slice_of,
    video_line,
)
from shop_bot.handlers.admin.common import adm, section
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import Totals
from shop_bot.services.render import Rendered

SECTION = "delivery_list"
# status of a delivery: (button, title)
STATES = {
    "sent": ("Отправлены", "Отправлены"),
    "pending": ("Ожидают", "Ожидают отправки"),
    "sending": ("Отправляются", "Отправляются сейчас"),
    "uncertain": ("Требуют проверки", "Требуют проверки"),
}
NOTE = "Подарки админа отправляются сразу и здесь не бывают."
SENT_NOTE = "🕐 начало отправки: в базе нет момента «отправлено»."


def head_of(status: str, totals: Totals) -> str:
    people = f"{totals.people} {plural(totals.people, 'получатель', 'получателя', 'получателей')}"
    return f"🚚 {STATES[status][1]}\n{totals.items} видео 👥 {people}"


@section(SECTION)
async def delivery_list(ctx: Ctx, data: AdmCb) -> Rendered:
    status = data.value if data.value in STATES else "sent"
    lists = ctx.uow.order_lists
    totals = await lists.delivery_totals(status)
    where = slice_of(totals.rows, data.page)
    rows = await lists.deliveries(status, PER_PAGE, where.offset)
    base = await links_base(ctx.bot)
    lines = [video_line(row, ctx.config.tz, base) for row in rows]
    body = numbered_links(lines, where.offset, EMPTY_QUEUE)
    notes = [NOTE, *([SENT_NOTE] if status == "sent" else [])]
    buttons = [
        *order_buttons(rows, where, SECTION, status),
        *pager(lambda n: adm(SECTION, "list", 0, n, status), where),
        [cb("⬅️ Назад", adm("video_delivery"))],
    ]
    return linked_panel(screen_text(head_of(status, totals), body, "\n".join(notes)), buttons)

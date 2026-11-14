"""«🎬 Видео» of the statistics: who got videos in the period, by person (an order is a line).
A line is «💵 🎬 №589 👤 @ник 🕐 14.11 12:44»; a video number is a link that brings the video to
the admin (handlers/admin/video_link.py). The filters are two buttons that open a choice
(the source, the period), «🔍 Подробно» opens the numbered lines that open an order."""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.admin_lists import (
    PER_PAGE,
    Linked,
    choice_row,
    numbered_links,
    order_buttons,
    pager,
    parse,
    period_in,
    person,
    screen_text,
    slice_of,
    source_icon,
    video_refs,
    when,
)
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.admin.stats import PERIODS, since_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import OrderRow, Totals
from shop_bot.services.commands import bot_username
from shop_bot.services.entities import utf16_len
from shop_bot.services.render import Rendered, Rows

SECTION = "st_vid"
# The source filter: its name and the order source it picks (None: all).
FILTERS = {"a": "Все", "b": "Покупки", "p": "Призы", "g": "Подарки"}
SOURCES = {"a": None, "b": "video", "p": "game", "g": "gift"}
GIFT_NOTE = "Подарки админа отправляются сразу и в очереди доставки не бывают."
DETAIL_HEAD = "🔍 Подробно\nНомер строки открывает заказ."


def value_of(period: str, kind: str) -> str:
    return f"{period}.{kind}"


def filter_label(kind: str) -> str:
    """«Все», «💵 Покупки»: the name of a source filter, with its sign."""
    return FILTERS[kind] if kind == "a" else f"{source_icon(SOURCES[kind])} {FILTERS[kind]}"


def head_of(period: str, totals: Totals) -> str:
    people = f"{totals.people} {plural(totals.people, 'получатель', 'получателя', 'получателей')}"
    return f"🎬 Выдано видео 📅 {PERIODS[period]}\n{totals.items} видео 👥 {people}"


def video_line(row: OrderRow, tz: ZoneInfo, base: str) -> Linked:
    """«💵 🎬 №589 👤 @ник 🕐 14.11 12:44», with the links of the numbers."""
    refs, entities = video_refs(row.link_ids, base)
    sign = f"{source_icon(row.source)} "
    shift = utf16_len(sign)
    moved = [e.model_copy(update={"offset": e.offset + shift}) for e in entities]
    return f"{sign}{refs} 👤 {person(row.who)} {when(row.at, tz)}", moved


def _screen(text: Linked, rows: Rows) -> Rendered:
    screen = panel(text[0], rows)
    screen.entities = text[1]
    screen.no_preview = True  # the numbers are links to the bot: no preview card under the list
    return screen


class Listing:
    """What a page of the list shows, loaded once for the list and for «Подробно»."""

    def __init__(self, ctx: Ctx, period: str, kind: str, page: int) -> None:
        self.ctx, self.period, self.kind, self.page = ctx, period, kind, page
        self.value = value_of(period, kind)

    async def load(self) -> None:
        ctx, source = self.ctx, SOURCES[self.kind]
        since = since_of(self.period, datetime.now(UTC), ctx.config.tz)
        lists = ctx.uow.order_lists
        self.totals = await lists.issued_totals(since, source)
        self.where = slice_of(self.totals.rows, self.page)
        self.page = self.where.page  # a stale page is held inside the list
        self.rows = await lists.issued(since, source, PER_PAGE, self.where.offset)
        base = f"https://t.me/{await bot_username(ctx.bot)}?start="
        lines = [video_line(row, ctx.config.tz, base) for row in self.rows]
        self.body = numbered_links(lines, self.where.offset)

    def call(self, action: str, page: int | None = None, value: str | None = None) -> str:
        return adm(SECTION, action, 0, page or self.page, value or self.value)


def _list(found: Listing) -> Rendered:
    orders = order_buttons(found.rows, found.where, SECTION, found.value)
    rows: Rows = [
        *pager(lambda n: found.call("list", n), found.where),
        *([[cb("🔍 Подробно", found.call("detail"))]] if orders else []),
        [
            cb(f"🎛 Источник: {FILTERS[found.kind]}", found.call("src")),
            cb(f"📅 Период: {PERIODS[found.period]}", found.call("per")),
        ],
        [cb("⬅️ Назад", adm("stats", value=found.period))],
    ]
    note = GIFT_NOTE if found.kind in ("a", "g") else ""
    return _screen(screen_text(head_of(found.period, found.totals), found.body, note), rows)


def _detail(found: Listing) -> Rendered:
    rows: Rows = [
        *order_buttons(found.rows, found.where, SECTION, found.value),
        [cb("⬅️ К списку", found.call("list"))],
    ]
    return _screen(screen_text(DETAIL_HEAD, found.body), rows)


def _source_choice(found: Listing) -> Rendered:
    options = {key: filter_label(key) for key in FILTERS}
    pick = choice_row(
        lambda key: adm(SECTION, "list", 0, 1, value_of(found.period, key)), options, found.kind
    )
    rows: Rows = [*([button] for button in pick), [cb("⬅️ Назад", found.call("list"))]]
    return panel("🎛 Источник\nЧьи выдачи показать.", rows)


def _period_choice(found: Listing) -> Rendered:
    pick = choice_row(
        lambda key: adm(SECTION, "list", 0, 1, value_of(key, found.kind)), PERIODS, found.period
    )
    rows: Rows = [*([button] for button in pick), [cb("⬅️ Назад", found.call("list"))]]
    return panel("📅 Период\nЗа какое время показать выдачи.", rows)


CHOICES = {"src": _source_choice, "per": _period_choice}


@section(SECTION)
async def videos_section(ctx: Ctx, data: AdmCb) -> Rendered:
    code, kind = parse(data.value, "today", "a")
    found = Listing(ctx, period_in(code), kind if kind in FILTERS else "a", data.page)
    if data.action in CHOICES:  # a choice needs no rows
        return CHOICES[data.action](found)
    await found.load()
    return (_detail if data.action == "detail" else _list)(found)

"""«🎬 Видео» of the statistics: who got videos in the period, by person (an order is a line).
A line is «💵 🎬 №589 👤 @ник 🕐 14.11 12:44»; a video number is a link that brings the video to
the admin (handlers/admin/video_link.py). The filters are two buttons that open a choice
(the source, the period), «🔍 Подробно» opens the numbered lines that open an order."""

from datetime import UTC, datetime

from shop_bot.handlers.admin.admin_lists import (
    PER_PAGE,
    linked_panel,
    links_base,
    numbered_links,
    order_buttons,
    pager,
    parse,
    period_in,
    pick_screen,
    screen_text,
    slice_of,
    source_icon,
    video_line,
)
from shop_bot.handlers.admin.common import adm, section
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.admin.stats import PERIODS, counted
from shop_bot.handlers.admin.stats_picture import counted_frame, dress, look_of
from shop_bot.handlers.admin.stats_videos_card import videos_card
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import Totals
from shop_bot.services.render import BtnSpec, Rendered, Rows

SECTION = "st_vid"
# The source filter: its name and the order source it picks (None: all).
FILTERS = {"a": "Все", "b": "Покупки", "p": "Призы", "g": "Подарки", "m": "Премиум"}
SOURCES = {"a": None, "b": "video", "p": "game", "g": "gift", "m": "premium"}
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


class Listing:
    """What a page of the list shows, loaded once for the list and for «Подробно»."""

    def __init__(self, ctx: Ctx, period: str, kind: str, page: int) -> None:
        self.ctx, self.period, self.kind, self.page = ctx, period, kind, page
        self.value = value_of(period, kind)

    async def load(self) -> None:
        ctx, source = self.ctx, SOURCES[self.kind]
        span = await counted(ctx, self.period, datetime.now(UTC))
        lists = ctx.uow.order_lists
        self.totals = await lists.issued_totals(span, source)
        self.where = slice_of(self.totals.rows, self.page)
        self.page = self.where.page  # a stale page is held inside the list
        self.rows = await lists.issued(span, source, PER_PAGE, self.where.offset)
        base = await links_base(ctx.bot)
        lines = [video_line(row, ctx.config.tz, base) for row in self.rows]
        self.body = numbered_links(lines, self.where.offset)

    def call(self, action: str, page: int | None = None, value: str | None = None) -> str:
        return adm(SECTION, action, 0, page or self.page, value or self.value)


def _list(found: Listing, look: BtnSpec) -> Rendered:
    orders = order_buttons(found.rows, found.where, SECTION, found.value)
    rows: Rows = [
        *pager(lambda n: found.call("list", n), found.where),
        [*([cb("🔍 Подробно", found.call("detail"))] if orders else []), look],
        [
            cb(f"🎛 Источник: {FILTERS[found.kind]}", found.call("src")),
            cb(f"📅 Период: {PERIODS[found.period]}", found.call("per")),
        ],
        [cb("⬅️ Назад", adm("stats", value=found.period))],
    ]
    note = GIFT_NOTE if found.kind in ("a", "g") else ""
    return linked_panel(screen_text(head_of(found.period, found.totals), found.body, note), rows)


def _detail(found: Listing) -> Rendered:
    rows: Rows = [
        *order_buttons(found.rows, found.where, SECTION, found.value),
        [cb("⬅️ К списку", found.call("list"))],
    ]
    return linked_panel(screen_text(DETAIL_HEAD, found.body), rows)


def _source_choice(found: Listing) -> Rendered:
    options = {key: filter_label(key) for key in FILTERS}
    return pick_screen(
        "🎛 Источник\nЧьи выдачи показать.",
        options,
        found.kind,
        lambda key: adm(SECTION, "list", 0, 1, value_of(found.period, key)),
        found.call("list"),
    )


def _period_choice(found: Listing) -> Rendered:
    return pick_screen(
        "📅 Период\nЗа какое время показать выдачи.",
        PERIODS,
        found.period,
        lambda key: adm(SECTION, "list", 0, 1, value_of(key, found.kind)),
        found.call("list"),
    )


CHOICES = {"src": _source_choice, "per": _period_choice}


@section(SECTION)
async def videos_section(ctx: Ctx, data: AdmCb) -> Rendered:
    code, kind = parse(data.value, "today", "a")
    found = Listing(ctx, period_in(code), kind if kind in FILTERS else "a", data.page)
    if data.action in CHOICES:  # a choice needs no rows
        return CHOICES[data.action](found)
    await found.load()
    if data.action == "detail":
        return _detail(found)
    look = await look_of(ctx, data)
    frame = await counted_frame(ctx, found.period, datetime.now(UTC))
    source = SOURCES[found.kind]
    return await dress(look, _list(found, look.button), lambda: videos_card(ctx, frame, source))

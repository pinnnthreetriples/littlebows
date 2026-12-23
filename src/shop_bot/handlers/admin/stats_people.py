"""«👥 Новые», «🏷 Промокоды» and «🔥 Активные» of the statistics: people with a moment and a
note, newest first. The total of each is the counter of the statistics screen."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.admin_lists import (
    PER_PAGE,
    Nav,
    numbered,
    parse,
    period_in,
    person,
    slice_of,
    stats_list,
    when,
)
from shop_bot.handlers.admin.common import adm, section
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.admin.stats import PERIODS, counted
from shop_bot.handlers.admin.stats_people_card import active_card, new_card, promo_card
from shop_bot.handlers.admin.stats_picture import Frame, counted_frame, dress, look_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import ActiveRow, NewUserRow, PromoUseRow
from shop_bot.repos.span import Span
from shop_bot.services.cards.model import Card
from shop_bot.services.render import Rendered

NEW, PROMO, ACTIVE = "st_new", "st_promo", "st_act"
ACTIVE_LEGEND = "🎮 играл 💵 платил"
DOING = {(True, False): "🎮", (False, True): "💵", (True, True): "🎮 💵"}


def new_line(row: NewUserRow, tz: ZoneInfo) -> str:
    """«👤 @ник 🕐 14.11 12:44 🔗 vk_october»; the source only where it is known."""
    line = f"👤 {person(row.who)} {when(row.at, tz)}"
    return f"{line} 🔗 {row.source}" if row.source else line


def promo_line(row: PromoUseRow, tz: ZoneInfo) -> str:
    """«🏷 SALE10 👤 @ник 🕐 14.11 12:44»."""
    return f"🏷 {row.code or 'код удалён'} 👤 {person(row.who)} {when(row.at, tz)}"


def active_line(row: ActiveRow, tz: ZoneInfo) -> str:
    """«🎮 💵 👤 @ник 🕐 14.11 12:44»: 🎮 played, 💵 paid; 🔥 for neither."""
    doing = DOING.get((row.played, row.paid), "🔥")
    return f"{doing} 👤 {person(row.who)} {when(row.at, tz)}"


@dataclass(frozen=True)
class Spec:
    """One of the three lists: its section, title, the words for the count (1, 2, 5), the legend
    of the signs under the lines (may be empty), the counter of the statistics screen and the function that writes the lines of a page."""

    target: str
    title: str
    noun: tuple[str, str, str]
    legend: str
    count: Callable[[Span], Awaitable[int]]
    page_lines: Callable[[Span, int, ZoneInfo], Awaitable[list[str]]]
    card: Callable[[Ctx, Frame], Awaitable[Card]]  # the picture over the list


async def _screen(ctx: Ctx, data: AdmCb, spec: Spec) -> Rendered:
    period = period_in(parse(data.value, "today")[0])
    span = await counted(ctx, period, datetime.now(UTC))
    total = await spec.count(span)
    where = slice_of(total, data.page)
    lines = await spec.page_lines(span, where.offset, ctx.config.tz)
    nav = Nav(
        where,
        period,
        lambda n: adm(spec.target, "list", 0, n, period),
        lambda p: adm(spec.target, "list", 0, 1, p),
    )
    head = f"{spec.title} 📅 {PERIODS[period]}\n{total} {plural(total, *spec.noun)}"
    look = await look_of(ctx, data)
    note = spec.legend if lines else ""
    screen = stats_list(head, numbered(lines, where.offset), nav, note, look.button)
    frame = await counted_frame(ctx, period, datetime.now(UTC))
    return await dress(look, screen, lambda: spec.card(ctx, frame))


@section(NEW)
async def new_section(ctx: Ctx, data: AdmCb) -> Rendered:
    async def page(span: Span, offset: int, tz: ZoneInfo) -> list[str]:
        rows = await ctx.uow.stat_lists.new_users(span, PER_PAGE, offset)
        return [new_line(r, tz) for r in rows]

    noun = ("человек", "человека", "человек")
    spec = Spec(NEW, "👥 Новые", noun, "", ctx.uow.stats.users_in, page, new_card)
    return await _screen(ctx, data, spec)


@section(PROMO)
async def promo_section(ctx: Ctx, data: AdmCb) -> Rendered:
    async def page(span: Span, offset: int, tz: ZoneInfo) -> list[str]:
        rows = await ctx.uow.stat_lists.promo_uses(span, PER_PAGE, offset)
        return [promo_line(r, tz) for r in rows]

    spec = Spec(
        PROMO,
        "🏷 Промокоды",
        ("использование", "использования", "использований"),
        "",
        ctx.uow.stats.promo_uses,
        page,
        promo_card,
    )
    return await _screen(ctx, data, spec)


@section(ACTIVE)
async def active_section(ctx: Ctx, data: AdmCb) -> Rendered:
    async def page(span: Span, offset: int, tz: ZoneInfo) -> list[str]:
        rows = await ctx.uow.stat_lists.active(span, PER_PAGE, offset)
        return [active_line(r, tz) for r in rows]

    noun = ("человек", "человека", "человек")
    stats = ctx.uow.stats
    spec = Spec(ACTIVE, "🔥 Активные", noun, ACTIVE_LEGEND, stats.active_users, page, active_card)
    return await _screen(ctx, data, spec)

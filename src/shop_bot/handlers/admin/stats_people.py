"""«👥 Новые», «🏷 Промокоды» and «🔥 Активные» of the statistics: people with a moment and a
note, newest first. The total of each is the counter of the statistics screen."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.admin_lists import (
    PER_PAGE,
    Nav,
    name_of,
    numbered,
    parse,
    period_in,
    slice_of,
    stamp,
    stats_list,
)
from shop_bot.handlers.admin.common import adm, section
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.admin.stats import PERIODS, since_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import ActiveRow, NewUserRow, PromoUseRow
from shop_bot.services.render import Rendered

NEW, PROMO, ACTIVE = "st_new", "st_promo", "st_act"
DOING = {(True, False): "играл", (False, True): "платил", (True, True): "играл и платил"}


def new_line(row: NewUserRow, tz: ZoneInfo) -> str:
    parts = [name_of(row.who), stamp(row.at, tz)]
    return " · ".join([*parts, f"источник: {row.source}"] if row.source else parts)


def promo_line(row: PromoUseRow, tz: ZoneInfo) -> str:
    return " · ".join([name_of(row.who), stamp(row.at, tz), row.code or "код удалён"])


def active_line(row: ActiveRow, tz: ZoneInfo) -> str:
    return " · ".join(
        [name_of(row.who), stamp(row.at, tz), DOING.get((row.played, row.paid), "активен")]
    )


@dataclass(frozen=True)
class Spec:
    """One of the three lists: its section, title, the words for the count (1, 2, 5), the
    counter of the statistics screen and the function that writes the lines of a page."""

    target: str
    title: str
    noun: tuple[str, str, str]
    count: Callable[[datetime | None], Awaitable[int]]
    page_lines: Callable[[datetime | None, int, ZoneInfo], Awaitable[list[str]]]


async def _screen(ctx: Ctx, data: AdmCb, spec: Spec) -> Rendered:
    period = period_in(parse(data.value, "today")[0])
    since = since_of(period, datetime.now(UTC), ctx.config.tz)
    total = await spec.count(since)
    where = slice_of(total, data.page)
    lines = await spec.page_lines(since, where.offset, ctx.config.tz)
    nav = Nav(
        where,
        period,
        lambda n: adm(spec.target, "list", 0, n, period),
        lambda p: adm(spec.target, "list", 0, 1, p),
    )
    head = f"{spec.title} · {PERIODS[period]}\n{total} {plural(total, *spec.noun)}"
    return stats_list(head, numbered(lines, where.offset), [], nav)


@section(NEW)
async def new_section(ctx: Ctx, data: AdmCb) -> Rendered:
    async def page(since: datetime | None, offset: int, tz: ZoneInfo) -> list[str]:
        rows = await ctx.uow.stat_lists.new_users(since, PER_PAGE, offset)
        return [new_line(r, tz) for r in rows]

    noun = ("человек", "человека", "человек")
    spec = Spec(NEW, "👥 Новые", noun, ctx.uow.stats.users_since, page)
    return await _screen(ctx, data, spec)


@section(PROMO)
async def promo_section(ctx: Ctx, data: AdmCb) -> Rendered:
    async def page(since: datetime | None, offset: int, tz: ZoneInfo) -> list[str]:
        rows = await ctx.uow.stat_lists.promo_uses(since, PER_PAGE, offset)
        return [promo_line(r, tz) for r in rows]

    spec = Spec(
        PROMO,
        "🏷 Промокоды",
        ("использование", "использования", "использований"),
        ctx.uow.stats.promo_uses,
        page,
    )
    return await _screen(ctx, data, spec)


@section(ACTIVE)
async def active_section(ctx: Ctx, data: AdmCb) -> Rendered:
    async def page(since: datetime | None, offset: int, tz: ZoneInfo) -> list[str]:
        rows = await ctx.uow.stat_lists.active(since, PER_PAGE, offset)
        return [active_line(r, tz) for r in rows]

    noun = ("человек", "человека", "человек")
    spec = Spec(ACTIVE, "🔥 Активные", noun, ctx.uow.stats.active_users, page)
    return await _screen(ctx, data, spec)

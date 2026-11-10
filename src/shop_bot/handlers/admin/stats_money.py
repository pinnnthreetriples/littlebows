"""«💰 Выручка» of the statistics: the money by kind of goods and the payments behind it. Refunded
Stars stay in the list with «↩️» but not in the sums; a free «промокод» payment is listed as such."""

from datetime import UTC, datetime

from shop_bot.handlers.admin.admin_lists import (
    PER_PAGE,
    Nav,
    choice_row,
    name_of,
    numbered,
    parse,
    pay_text,
    period_in,
    slice_of,
    stamp,
    stats_list,
)
from shop_bot.handlers.admin.common import adm, section
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.admin.stats import GOODS, PERIODS, money, since_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import PayRow
from shop_bot.repos.stats import Money
from shop_bot.services.render import Rendered

SECTION = "st_cash"
LABELS = dict(GOODS)
KINDS = {"a": None, "v": "video", "f": "full_access", "t": "game_tries"}
TABS = {"a": "Все", "v": "🎬 Видео", "f": "💎 Доступ", "t": "🍀 Попытки"}


def pay_line(row: PayRow, tz) -> str:
    pay = row.pay
    what = LABELS.get(pay.kind, pay.kind)
    if pay.kind != "full_access" and pay.item:
        what += f" ×{pay.item}"
    return " · ".join([name_of(row.who), stamp(row.at, tz), what, pay_text(pay)])


async def _head(ctx: Ctx, period: str, since: datetime | None) -> list[str]:
    stats = ctx.uow.stats
    found = await stats.revenue(since)
    lines = [f"💰 Выручка · {PERIODS[period]}", f"Всего: {money(sum(found.values(), Money()))}"]
    lines += [f"{label}: {money(found.get(kind, Money()))}" for kind, label in GOODS]
    refunded = await stats.refunded_stars(since)
    if refunded:
        lines.append(f"↩️ Возвращено Stars (не в выручке): ⭐ {refunded}")
    return lines


@section(SECTION)
async def money_section(ctx: Ctx, data: AdmCb) -> Rendered:
    code, tab = parse(data.value, "today", "a")
    period, tab = period_in(code), tab if tab in KINDS else "a"
    since = since_of(period, datetime.now(UTC), ctx.config.tz)
    totals = await ctx.uow.stat_lists.payments_totals(since, KINDS[tab])
    where = slice_of(totals.rows, data.page)
    rows = await ctx.uow.stat_lists.payments(since, KINDS[tab], PER_PAGE, where.offset)
    head = "\n".join(await _head(ctx, period, since))
    count = f"{totals.rows} {plural(totals.rows, 'оплата', 'оплаты', 'оплат')}"
    people = f"{totals.people} {plural(totals.people, 'плательщик', 'плательщика', 'плательщиков')}"
    return stats_list(
        head,
        f"{count} · {people}\n\n"
        + numbered([pay_line(r, ctx.config.tz) for r in rows], where.offset),
        [choice_row(lambda k: adm(SECTION, "list", 0, 1, f"{period}.{k}"), TABS, tab)],
        Nav(
            where,
            period,
            lambda n: adm(SECTION, "list", 0, n, f"{period}.{tab}"),
            lambda p: adm(SECTION, "list", 0, 1, f"{p}.{tab}"),
        ),
    )

"""«💰 Выручка» of the statistics: the money by kind of goods and the payments behind it. A line is
«1. 💵 ⭐ 80 Stars 🎬 ×3 👤 @ник 🕐 14.11 12:44». Refunded Stars stay in the list with «↩️» but
not in the sums; a free «промокод» payment is listed as such. The filters are buttons that open a
choice (the kind of goods, the period)."""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.admin_lists import (
    PER_PAGE,
    numbered,
    pager,
    pairs,
    parse,
    pay_text,
    period_in,
    person,
    pick_screen,
    slice_of,
    when,
)
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.admin.stats import GOODS, PERIODS, counted, money
from shop_bot.handlers.admin.stats_finance import finance_text
from shop_bot.handlers.admin.stats_money_card import money_card
from shop_bot.handlers.admin.stats_picture import counted_frame, dress, look_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import PayRow, Totals
from shop_bot.repos.stats import Money
from shop_bot.services.games.finance_summary import summary
from shop_bot.services.render import BtnSpec, Rendered, Rows

SECTION = "st_cash"
SIGNS = {
    "video": "🎬",
    "full_access": "💎",
    "game_tries": "🍀",
    "premium": "💎",
    "game_stars": "🌟",
}
KINDS = {
    "a": None,
    "v": "video",
    "f": "full_access",
    "t": "game_tries",
    "p": "premium",
    "s": "game_stars",
}
TABS = {
    "a": "Все",
    "v": "🎬 Видео",
    "f": "💎 Доступ",
    "t": "🍀 Попытки",
    "p": "💎 Премиум",
    "s": "🌟 Звёзды игр",
}


def pay_line(row: PayRow, tz: ZoneInfo) -> str:
    """«💵 ⭐ 80 Stars 🎬 ×3 👤 @ник 🕐 14.11 12:44»."""
    pay = row.pay
    what = SIGNS.get(pay.kind, pay.kind)
    if pay.kind not in ("full_access", "premium") and pay.item:
        what += f" ×{pay.item}"
    return f"💵 {pay_text(pay)} {what} 👤 {person(row.who)} {when(row.at, tz)}"


def goods_line(kind: str, label: str, amount: Money, tries: int) -> str:
    """«🎬 Видео ⭐ 80 💵 $0»; the tries also say how many were bought: «🍀 Попытки ⭐ 40 💵 $0,
    куплено 25»."""
    line = f"{label} {money(amount)}"
    return f"{line}, куплено {tries}" if kind == "game_tries" and tries else line


def head_lines(
    period: str, found: dict[str, Money], refunded: int, totals: Totals, tries: int = 0
) -> list[str]:
    """The sums of the period by kind of goods (with the tries bought), the refunds apart and
    the number of payments."""
    lines = [f"💰 Выручка 📅 {PERIODS[period]}", f"Всего {money(sum(found.values(), Money()))}"]
    lines += [goods_line(kind, label, found.get(kind, Money()), tries) for kind, label in GOODS]
    if refunded:
        lines.append(f"↩️ Возвращено Stars (не в выручке) ⭐ {refunded}")
    count = f"{totals.rows} {plural(totals.rows, 'оплата', 'оплаты', 'оплат')}"
    people = f"{totals.people} {plural(totals.people, 'плательщик', 'плательщика', 'плательщиков')}"
    return [*lines, f"{count} 👥 {people}"]


class Listing:
    """The filters of the list and the buttons that change them."""

    def __init__(self, ctx: Ctx, data: AdmCb) -> None:
        code, tab = parse(data.value, "today", "a")
        self.ctx, self.page = ctx, data.page
        self.period, self.tab = period_in(code), tab if tab in KINDS else "a"

    def call(self, action: str, page: int | None = None) -> str:
        return adm(SECTION, action, 0, page or self.page, f"{self.period}.{self.tab}")

    def with_filter(self, period: str | None = None, tab: str | None = None) -> str:
        """The list again from its first page, with one filter changed."""
        return adm(SECTION, "list", 0, 1, f"{period or self.period}.{tab or self.tab}")


async def _list(found: Listing, look: BtnSpec) -> Rendered:
    ctx = found.ctx
    span = await counted(ctx, found.period, datetime.now(UTC))
    lists, stats = ctx.uow.stat_lists, ctx.uow.stats
    totals = await lists.payments_totals(span, KINDS[found.tab])
    where = slice_of(totals.rows, found.page)
    rows = await lists.payments(span, KINDS[found.tab], PER_PAGE, where.offset)
    revenue, refunds = await stats.revenue(span), await stats.refunded_stars(span)
    head = head_lines(found.period, revenue, refunds, totals, await stats.tries_bought(span))
    body = numbered([pay_line(row, ctx.config.tz) for row in rows], where.offset)
    filters = [
        cb(f"🎛 Тип: {TABS[found.tab]}", found.call("kind")),
        cb(f"📅 Период: {PERIODS[found.period]}", found.call("per")),
        look,
    ]
    buttons: Rows = [
        *pager(lambda n: found.call("list", n), where),
        *pairs(filters),
        [cb("💼 Касса и риски", found.call("finance"))],
        [cb("⬅️ Назад", adm("stats", value=found.period))],
    ]
    return panel("\n".join(head) + "\n\n" + body, buttons)


async def _kind_choice(found: Listing) -> Rendered:
    return pick_screen(
        "🎛 Тип\nЧто куплено.",
        TABS,
        found.tab,
        lambda key: found.with_filter(tab=key),
        found.call("list"),
    )


async def _period_choice(found: Listing) -> Rendered:
    return pick_screen(
        "📅 Период\nЗа какое время показать оплаты.",
        PERIODS,
        found.period,
        lambda key: found.with_filter(period=key),
        found.call("list"),
    )


CHOICES = {"kind": _kind_choice, "per": _period_choice}


@section(SECTION)
async def money_section(ctx: Ctx, data: AdmCb) -> Rendered:
    """A choice of a filter, or the list with its picture (stats_money_card.py)."""
    found = Listing(ctx, data)
    if data.action == "finance":
        now = datetime.now(UTC)
        span = await counted(ctx, found.period, now)
        report = await summary(ctx.uow, span, now.replace(tzinfo=None))
        return panel(
            finance_text(report, PERIODS[found.period]), [[cb("⬅️ Назад", found.call("list"))]]
        )
    if data.action in CHOICES:
        return await CHOICES[data.action](found)
    look = await look_of(ctx, data)
    screen = await _list(found, look.button)
    frame = await counted_frame(ctx, found.period, datetime.now(UTC))
    return await dress(look, screen, lambda: money_card(ctx, frame, KINDS[found.tab]))

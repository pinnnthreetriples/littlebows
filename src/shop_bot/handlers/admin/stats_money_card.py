"""The picture over «💰 Выручка»: the revenue of the period (of the chosen goods) with its change,
the payments and the payers, the Stars refunded (the tries bought instead when only tries are
shown: the refunds are in the text), the revenue by goods when all goods are shown, and the Stars
by day. The numbers are those of the text (repos/stats.py, repos/stats_lists.py)."""

from shop_bot.handlers.admin.stats import GOODS
from shop_bot.handlers.admin.stats_picture import Frame, money_change, money_value
from shop_bot.handlers.context import Ctx
from shop_bot.repos.span import Span
from shop_bot.repos.stats import Money
from shop_bot.services.cards.model import Card, Line, Rank, Series, Tile, change, share, stack
from shop_bot.services.stats_days import sum_by_day

BADGE = "ВЫРУЧКА"
NAMES = {kind: label.split(" ", 1)[1] for kind, label in GOODS}  # the emoji is not drawn


def _total(found: dict[str, Money], kind: str | None) -> Money:
    if kind is not None:
        return found.get(kind, Money())
    return sum(found.values(), Money())


def goods_rank(found: dict[str, Money]) -> Rank:
    """The revenue by goods, each a share of the whole in Stars (in dollars when there were no
    Stars), the goods that took nothing left out."""
    whole = _total(found, None)
    in_stars = whole.stars > 0

    def amount(money: Money) -> int:
        return money.stars if in_stars else money.cents

    lines = tuple(
        Line(NAMES[kind], money_value(found[kind]), share(amount(found[kind]), amount(whole)))
        for kind, _ in GOODS
        if found.get(kind, Money()) != Money()
    )
    return Rank("По товарам", lines)  # the whole is the big number above it


async def money_card(ctx: Ctx, frame: Frame, kind: str | None) -> Card:
    """`kind` is the goods the list is filtered by, None for all."""
    stats, lists = ctx.uow.stats, ctx.uow.stat_lists
    span, before = frame.span, frame.before
    found = await stats.revenue(span)
    old = await stats.revenue(before) if before else None
    totals = await lists.payments_totals(span, kind)
    was = await lists.payments_totals(before, kind) if before else None
    revenue = _total(found, kind)
    tiles = (
        Tile("Выручка", money_value(revenue), money_change(revenue, _old(old, kind))),
        Tile("Оплат", str(totals.rows), change(totals.rows, was.rows if was else None)),
        Tile("Платили", str(totals.people), change(totals.people, was.people if was else None)),
        await _last_tile(ctx, frame, kind),
    )
    rest = (goods_rank(found),) if kind is None and revenue != Money() else ()
    return frame.card(BADGE, stack(tiles, *rest, *await _chart(ctx, frame, kind)))


async def _last_tile(ctx: Ctx, frame: Frame, kind: str | None) -> Tile:
    """The tries bought, with their change, when only tries are shown; else the Stars refunded."""
    stats = ctx.uow.stats
    if kind != "game_tries":
        return Tile("Возврат", f"{await stats.refunded_stars(frame.span, kind)} Stars")
    bought = await stats.tries_bought(frame.span)
    was = await stats.tries_bought(frame.before) if frame.before else None
    return Tile("Куплено попыток", str(bought), change(bought, was))


def _old(found: dict[str, Money] | None, kind: str | None) -> Money | None:
    return None if found is None else _total(found, kind)


async def _chart(ctx: Ctx, frame: Frame, kind: str | None) -> tuple[Series, ...]:
    if not frame.days:
        return ()
    span: Span = frame.chart_span
    stars = sum_by_day(await ctx.uow.daily.paid_stars(span, kind), frame.days, frame.tz)
    return (Series("Выручка по дням, Stars", frame.days, stars, f"{sum(stars)} Stars"),)

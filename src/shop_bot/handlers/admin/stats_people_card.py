"""The pictures over «👥 Новые», «🔥 Активные» and «🏷 Промокоды»: the count of the list with its
change, what it is made of (tagged and untagged newcomers, who played and who paid, people and
codes), the tags or codes most used, and the count by day. The numbers are those of the lists
(repos/stats.py counts them, repos/stats_daily.py gives their days)."""

from shop_bot.handlers.admin.stats_picture import Frame
from shop_bot.handlers.context import Ctx
from shop_bot.services.cards.model import Card, Line, Rank, Series, Tile, change, share, stack
from shop_bot.services.stats_days import count_by_day, people_by_day

SHOWN = 5  # the tags and codes on the picture
UNTAGGED = "без метки"
DELETED = "код удалён"


def top_rank(title: str, found: list[tuple[str, int]], whole: int, rest: str = "") -> Rank:
    """The most used of `found`, each a share of `whole`; `rest` names a last line for what is
    left of the whole (mint), if anything is."""
    lines = [Line(name, str(n), share(n, whole)) for name, n in found[:SHOWN]]
    left = whole - sum(n for _, n in found)
    if rest and left > 0:
        lines.append(Line(rest, str(left), share(left, whole), tone="mint"))
    return Rank(title, tuple(lines))  # the whole is the big number above it


async def new_card(ctx: Ctx, frame: Frame) -> Card:
    stats = ctx.uow.stats
    new = await stats.users_in(frame.span)
    old = await stats.users_in(frame.before) if frame.before else None
    tags = await stats.sources_in(frame.span)
    tagged = sum(n for _, n in tags)
    tiles = (
        Tile("Новые", str(new), change(new, old)),
        Tile("С меткой", str(tagged)),
        Tile("Без метки", str(new - tagged)),
    )
    rest = (top_rank("Откуда пришли", tags, new, UNTAGGED),) if tagged else ()
    days: tuple[Series, ...] = ()
    if frame.days:
        moments = await ctx.uow.daily.joined(frame.chart_span)
        values = count_by_day(moments, frame.days, frame.tz)
        days = (Series("Новые по дням", frame.days, values, str(sum(values)), "mint"),)
    return frame.card("НОВЫЕ", stack(tiles, *rest, *days))


async def active_card(ctx: Ctx, frame: Frame) -> Card:
    stats = ctx.uow.stats
    active = await stats.active_users(frame.span)
    old = await stats.active_users(frame.before) if frame.before else None
    played, paid, joined = await stats.active_split(frame.span)
    was = await stats.active_split(frame.before) if frame.before else None
    tiles = (
        Tile("Активные", str(active), change(active, old)),
        Tile("Играли", str(played), change(played, was[0] if was else None)),
        Tile("Платили", str(paid), change(paid, was[1] if was else None)),
        Tile("Новых", str(joined), change(joined, was[2] if was else None)),
    )
    days: tuple[Series, ...] = ()
    if frame.days:
        rows = await ctx.uow.daily.active(frame.chart_span)
        values = people_by_day(rows, frame.days, frame.tz)
        days = (Series("Активные по дням", frame.days, values, f"{active} разных", "mint"),)
    return frame.card("АКТИВНЫЕ", stack(tiles, *days))


async def promo_card(ctx: Ctx, frame: Frame) -> Card:
    stats = ctx.uow.stats
    uses = await stats.promo_uses(frame.span)
    old = await stats.promo_uses(frame.before) if frame.before else None
    people, codes = await stats.promo_codes(frame.span)
    named = [(code or DELETED, n) for code, n in codes]
    tiles = (
        Tile("Использований", str(uses), change(uses, old)),
        Tile("Людей", str(people)),
        Tile("Кодов", str(len(codes))),
    )
    rest = (top_rank("Топ кодов", named, uses),) if uses else ()
    days: tuple[Series, ...] = ()
    if frame.days:
        moments = await ctx.uow.daily.promo_uses(frame.chart_span)
        values = count_by_day(moments, frame.days, frame.tz)
        days = (Series("Промокоды по дням", frame.days, values, str(sum(values))),)
    return frame.card("ПРОМОКОДЫ", stack(tiles, *rest, *days))

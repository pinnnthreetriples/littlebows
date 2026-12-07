"""The picture over «🎮 Игры»: the plays of the period (of the chosen kind and game) with their
change, the players, the free plays and the plays on tries, the plays by game when all games are
shown, and the plays by day — free in mint, on tries in gold. The numbers are those of the list
(repos/stats_lists.py, repos/stats.py)."""

from shop_bot.handlers.admin.stats_picture import Frame
from shop_bot.handlers.context import Ctx
from shop_bot.repos.list_rows import Totals
from shop_bot.services.cards.model import Card, Line, Rank, Series, Tile, change, share, stack
from shop_bot.services.stats_days import count_by_day

BADGE = "ИГРЫ"


def games_rank(found: dict[str, int]) -> Rank:
    """The plays by game, each a share of all of them, the games nobody played left out."""
    whole = sum(found.values())
    ordered = sorted(found.items(), key=lambda item: -item[1])
    lines = tuple(Line(title, str(n), share(n, whole)) for title, n in ordered if n)
    return Rank("По играм", lines)  # the whole is the big number above it


async def games_card(
    ctx: Ctx, frame: Frame, free: bool | None, game_id: int | None, games: dict[int, str]
) -> Card:
    """`free` and `game_id` are the filters of the list (None: all); `games` the titles."""
    lists, stats, span, before = ctx.uow.stat_lists, ctx.uow.stats, frame.span, frame.before
    totals = await lists.plays_totals(span, free, game_id)
    was: Totals | None = await lists.plays_totals(before, free, game_id) if before else None
    free_plays, tries = await stats.plays(span, game_id)
    tiles = (
        Tile("Игр", str(totals.rows), change(totals.rows, was.rows if was else None)),
        Tile("Игроков", str(totals.people), change(totals.people, was.people if was else None)),
        Tile("Бесплатные", str(free_plays)),
        Tile("За попытки", str(tries)),
    )
    rest: tuple[Rank, ...] = ()
    if game_id is None and len(games) > 1 and totals.rows:
        found = {
            title: (await lists.plays_totals(span, free, key)).rows for key, title in games.items()
        }
        rest = (games_rank(found),)
    return frame.card(BADGE, stack(tiles, *rest, *await _charts(ctx, frame, free, game_id)))


async def _charts(
    ctx: Ctx, frame: Frame, free: bool | None, game_id: int | None
) -> tuple[Series, ...]:
    if not frame.days:
        return ()
    rows = await ctx.uow.daily.plays(frame.chart_span, free, game_id)
    kinds = (("Бесплатные по дням", True, "mint"), ("За попытки по дням", False, "gold"))
    charts = []
    for label, kind, tone in kinds:
        if free is not None and free != kind:
            continue
        moments = [at for at, is_free in rows if is_free == kind]
        values = count_by_day(moments, frame.days, frame.tz)
        charts.append(Series(label, frame.days, values, str(sum(values)), tone))
    return tuple(charts)

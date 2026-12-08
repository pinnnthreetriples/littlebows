"""The picture over «🎬 Видео»: the videos handed out in the period (from the chosen source) with
their change, the people who got them, the videos by source when all sources are shown, and the
videos by day. The numbers are those of the list (repos/order_lists.py)."""

from shop_bot.handlers.admin.stats_picture import Frame
from shop_bot.handlers.context import Ctx
from shop_bot.repos.list_rows import Totals
from shop_bot.services.cards.model import Card, Line, Rank, Series, Tile, change, share, stack
from shop_bot.services.stats_days import count_by_day

BADGE = "ВИДЕО"
# The order sources of the list, as the card names them.
SOURCES = {"video": "Покупки", "game": "Призы игр", "gift": "Подарки", "premium": "Премиум"}
TONES = {"game": "mint"}


def sources_rank(found: dict[str, int]) -> Rank:
    """The videos by source, each a share of all of them, the sources that gave none left out.
    An issue whose order is gone has no source: it is in the total, not in a line."""
    whole = sum(found.values())
    lines = tuple(
        Line(SOURCES[key], str(n), share(n, whole), tone=TONES.get(key, "gold"))
        for key, n in found.items()
        if n
    )
    return Rank("По источникам", lines)


async def videos_card(ctx: Ctx, frame: Frame, source: str | None) -> Card:
    """`source` is the order source the list is filtered by, None for all."""
    lists, span, before = ctx.uow.order_lists, frame.span, frame.before
    totals = await lists.issued_totals(span, source)
    was: Totals | None = await lists.issued_totals(before, source) if before else None
    tiles = [
        Tile("Выдано видео", str(totals.items), change(totals.items, was.items if was else None)),
        Tile("Людей", str(totals.people), change(totals.people, was.people if was else None)),
    ]
    rest: tuple[Rank, ...] = ()
    if source is None and totals.items:
        found = {key: (await lists.issued_totals(span, key)).items for key in SOURCES}
        tiles += [Tile("Покупки", str(found["video"])), Tile("Призы", str(found["game"]))]
        rest = (sources_rank(found),)
    return frame.card(BADGE, stack(tiles, *rest, *await _chart(ctx, frame, source)))


async def _chart(ctx: Ctx, frame: Frame, source: str | None) -> tuple[Series, ...]:
    if not frame.days:
        return ()
    moments = await ctx.uow.daily.issued(frame.chart_span, source)
    values = count_by_day(moments, frame.days, frame.tz)
    return (Series("Видео по дням", frame.days, values, str(sum(values)), "mint"),)

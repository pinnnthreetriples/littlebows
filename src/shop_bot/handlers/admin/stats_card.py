"""The picture over «📊 Статистика»: the period's revenue, new, active people and videos with
their change against the period before (cut at the same time into it), and bars by day for
«7 дней», «30 дней» and «Всего» (its last 30 days). Every number comes from the same
repos/stats.py functions as the buttons under it, and the bars from the same rows
(repos/stats_daily.py), so the picture and the buttons cannot disagree."""

from datetime import UTC, datetime

from shop_bot.handlers.admin.common import section
from shop_bot.handlers.admin.stats import period_of, stats_text
from shop_bot.handlers.admin.stats_picture import (
    Frame,
    counted_frame,
    dress,
    look_of,
    money_change,
    money_value,
)
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.span import Span
from shop_bot.repos.stats import Money, StatsRepo
from shop_bot.services.cards.model import Card, Series, Tile, change, stack
from shop_bot.services.render import Rendered
from shop_bot.services.stats_days import count_by_day, sum_by_day

BADGE = "СТАТИСТИКА"


async def _revenue(stats: StatsRepo, span: Span) -> Money:
    return sum((await stats.revenue(span)).values(), Money())


async def _tiles(ctx: Ctx, frame: Frame) -> tuple[Tile, ...]:
    stats, span, before = ctx.uow.stats, frame.span, frame.before
    revenue = await _revenue(stats, span)
    old_revenue = await _revenue(stats, before) if before else None
    counts = []
    for count in (stats.users_in, stats.active_users, stats.videos_issued):
        old = await count(before) if before else None
        counts.append((await count(span), old))
    (new, old_new), (active, old_active), (videos, old_videos) = counts
    return (
        Tile("Выручка", money_value(revenue), money_change(revenue, old_revenue)),
        Tile("Новые", str(new), change(new, old_new)),
        Tile("Активные", str(active), change(active, old_active)),
        Tile("Видео", str(videos), change(videos, old_videos)),
    )


async def _charts(ctx: Ctx, frame: Frame) -> tuple[Series, ...]:
    days = frame.days
    if not days:
        return ()
    daily, span, tz = ctx.uow.daily, frame.chart_span, frame.tz
    stars = sum_by_day(await daily.paid_stars(span), days, tz)
    new = count_by_day(await daily.joined(span), days, tz)
    return (
        Series("Выручка по дням, Stars", days, stars, f"{sum(stars)} Stars"),
        Series("Новые по дням", days, new, str(sum(new)), "mint"),
    )


async def stats_card(ctx: Ctx, frame: Frame) -> Card:
    tiles = await _tiles(ctx, frame)
    return frame.card(BADGE, stack(tiles, *await _charts(ctx, frame)))


@section("stats")
async def stats_section(ctx: Ctx, data: AdmCb) -> Rendered:
    """«📊 Статистика»: the picture with the text and the buttons under it."""
    period = period_of(data.value)
    look = await look_of(ctx, data)
    screen = await stats_text(ctx, period, look.button)
    frame = await counted_frame(ctx, period, datetime.now(UTC))
    return await dress(look, screen, lambda: stats_card(ctx, frame))

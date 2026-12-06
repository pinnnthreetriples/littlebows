"""The picture over «📊 Статистика»: the period's revenue, new, active people and videos with
their change against the period before (cut at the same time into it), and bars by day for «7 дней», «30 дней» and «Всего»
(its last 30 days). Every number comes from the same repos/stats.py functions as the buttons
under it, a day at a time for the bars, so the picture and the buttons cannot disagree."""

import asyncio
import logging
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta, tzinfo

from shop_bot.handlers.admin.common import section
from shop_bot.handlers.admin.stats import (
    DAYS_BACK,
    PERIODS,
    midnight,
    parse_mode,
    previous_span,
    span_of,
    stats_text,
)
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.span import Span
from shop_bot.repos.stats import Money, StatsRepo
from shop_bot.services import uploads
from shop_bot.services.cards.draw import render
from shop_bot.services.cards.model import Card, Series, Tile, change
from shop_bot.services.pricing import usd
from shop_bot.services.render import Media, Rendered

log = logging.getLogger(__name__)

TITLE = "СТАТИСТИКА"
ALL_DAYS = 30  # «Всего» draws its last 30 days
# What Telegram takes under a photo, in UTF-16 units (an emoji is two); a longer text goes
# without the picture rather than being refused with it.
CAPTION_LIMIT = 1024
NEW_COLOR = "#5B9BFF"


def money_value(amount: Money) -> str:
    """«812 Stars · $14.50»; a currency with nothing in it is left out."""
    parts = [f"{amount.stars} Stars"] if amount.stars else []
    if amount.cents:
        parts.append(usd(amount.cents))
    return " · ".join(parts) or "0"


def money_change(now: Money, before: Money | None) -> float | None:
    """Against the period before, in Stars; in dollars when the shop took no Stars."""
    if before is None:
        return None
    if now.stars or before.stars:
        return change(now.stars, before.stars)
    return change(now.cents, before.cents)


def chart_days(period: str, today: date) -> tuple[date, ...]:
    """The days the bars cover: none for «Сегодня» and «Вчера»."""
    if period in ("today", "yday"):
        return ()
    back = DAYS_BACK.get(period, ALL_DAYS - 1)
    return tuple(today - timedelta(days=n) for n in range(back, -1, -1))


def subtitle(period: str, today: date) -> str:
    if period == "yday":
        return f"Вчера · {today - timedelta(days=1):%d.%m}"
    if period == "all":
        return f"Всего · по дням за {ALL_DAYS} дней"
    first = today - timedelta(days=DAYS_BACK[period])
    if first == today:
        return f"{PERIODS[period]} · {today:%d.%m}"
    return f"{PERIODS[period]} · {first:%d.%m} – {today:%d.%m}"


def same_time_before(period: str, now: datetime, tz: tzinfo) -> Span | None:
    """The span the change is counted against: the period before, cut at the same time into it.
    At 10:00 «Сегодня» is compared with yesterday until 10:00, not with all of yesterday, which
    would show every morning as a fall. «Вчера» is a whole day and is compared with a whole day."""
    before = previous_span(period, now, tz)
    if before is None or before.since is None or period == "yday":
        return before
    since = span_of(period, now, tz).since
    if since is None:
        return before
    elapsed = now.astimezone(UTC).replace(tzinfo=None) - since
    return Span(before.since, before.since + elapsed)


async def _revenue(stats: StatsRepo, span: Span) -> Money:
    return sum((await stats.revenue(span)).values(), Money())


async def _tiles(ctx: Ctx, period: str, now: datetime) -> tuple[Tile, ...]:
    stats, tz = ctx.uow.stats, ctx.config.tz
    span, before = span_of(period, now, tz), same_time_before(period, now, tz)
    revenue = await _revenue(stats, span)
    old_revenue = await _revenue(stats, before) if before else None
    counts = []
    for count in (stats.users_in, stats.active_users, stats.videos_issued):
        old = await count(before) if before else None
        counts.append((await count(span), old))
    (new, old_new), (active, old_active), (videos, old_videos) = counts
    return (
        Tile("Выручка", money_value(revenue), money_change(revenue, old_revenue), accent=True),
        Tile("Новые", str(new), change(new, old_new)),
        Tile("Активные", str(active), change(active, old_active)),
        Tile("Выдано видео", str(videos), change(videos, old_videos)),
    )


async def _charts(ctx: Ctx, days: tuple[date, ...]) -> tuple[Series, ...]:
    if not days:
        return ()
    stats, tz = ctx.uow.stats, ctx.config.tz
    stars, new = [], []
    for day in days:
        span = Span(midnight(day, tz), midnight(day + timedelta(days=1), tz))
        stars.append((await _revenue(stats, span)).stars)
        new.append(await stats.users_in(span))
    return (
        Series("Выручка по дням, Stars", days, tuple(stars), f"{sum(stars)} Stars"),
        Series("Новые по дням", days, tuple(new), str(sum(new)), NEW_COLOR),
    )


async def stats_card(ctx: Ctx, period: str, now: datetime) -> Card:
    today = now.astimezone(ctx.config.tz).date()
    tiles = await _tiles(ctx, period, now)
    charts = await _charts(ctx, chart_days(period, today))
    return Card(TITLE, subtitle(period, today), tiles, charts)


async def card_media(card: Card) -> Media:
    """The card as the screen's picture: drawn and uploaded once for the same numbers."""
    key = card.key("stats")
    file_id = uploads.known(key)
    if file_id is not None:
        return Media(file_id)
    return Media(key, upload=await asyncio.to_thread(render, card))


@section("stats")
async def stats_section(ctx: Ctx, data: AdmCb) -> Rendered:
    """«📊 Статистика»: the picture with the text and the buttons under it. A picture that
    cannot be drawn leaves the screen as text, never broken."""
    period, picture = parse_mode(data.value)
    screen = await stats_text(ctx, period, picture)
    if not picture or len(screen.text.encode("utf-16-le")) // 2 > CAPTION_LIMIT:
        return screen
    try:
        media = await card_media(await stats_card(ctx, period, datetime.now(UTC)))
    except (OSError, ValueError) as error:
        log.warning("stats: the card was not drawn, the screen goes as text: %s", error)
        return screen
    return replace(screen, media=media)

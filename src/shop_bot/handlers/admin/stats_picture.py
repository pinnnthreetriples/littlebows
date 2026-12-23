"""The picture over a screen of the statistics, shared by all of them: the period it shows
(`Frame`: its days for the bars, the span its changes are counted against), the switch between
the picture and text only (`Look`, remembered for each admin) and the picture put over the
screen (`dress`), drawn once for the same numbers. A screen whose picture cannot be drawn, or
whose text is too long to go under a photo, goes as text, never broken."""

import asyncio
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, timedelta, tzinfo
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.common import adm
from shop_bot.handlers.admin.stats import (
    DAYS_BACK,
    PERIODS,
    counted,
    midnight,
    previous_span,
    span_of,
)
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.span import Span
from shop_bot.repos.stats import Money
from shop_bot.services import uploads
from shop_bot.services.cards.draw import render
from shop_bot.services.cards.model import Block, Card, change
from shop_bot.services.pricing import usd
from shop_bot.services.render import BtnSpec, Media, Rendered

log = logging.getLogger(__name__)

ALL_DAYS = 30  # «Всего» draws its last 30 days
# What Telegram takes under a photo, in UTF-16 units (an emoji is two).
CAPTION_LIMIT = 1024
LOOK = "look"  # the action of the button that switches the picture on and off
TEXT_ONLY = "stats_text_only:{}"  # the setting of an admin who switched the picture off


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
    """The days under the period's name: «30.11 – 06.12», «06.12»."""
    if period == "yday":
        return f"{today - timedelta(days=1):%d.%m}"
    if period == "all":
        return f"по дням — последние {ALL_DAYS} дней"
    first = today - timedelta(days=DAYS_BACK[period])
    if first == today:
        return f"{today:%d.%m}"
    return f"{first:%d.%m} – {today:%d.%m}"


def same_time_before(
    period: str, now: datetime, tz: tzinfo, without: frozenset[int] = frozenset()
) -> Span | None:
    """The span the change is counted against: the period before, cut at the same time into it.
    At 10:00 «Сегодня» is compared with yesterday until 10:00, not with all of yesterday, which
    would show every morning as a fall. «Вчера» is a whole day and is compared with a whole day."""
    before = previous_span(period, now, tz, without)
    if before is None or before.since is None or period == "yday":
        return before
    since = span_of(period, now, tz).since
    if since is None:
        return before
    elapsed = now.astimezone(UTC).replace(tzinfo=None) - since
    return replace(before, until=before.since + elapsed)


@dataclass(frozen=True)
class Frame:
    """A period as a card shows it: `span` its time, `before` what its changes are counted
    against (None for «Всего»), `days` the days of its bars (none for a single day)."""

    period: str
    span: Span
    before: Span | None
    days: tuple[date, ...]
    subtitle: str
    tz: ZoneInfo

    @property
    def chart_span(self) -> Span:
        """From 00:00 of the first day of the bars to the end of the last one."""
        last = self.days[-1] + timedelta(days=1)
        since, until = midnight(self.days[0], self.tz), midnight(last, self.tz)
        return Span(since, until, self.span.without)

    def card(self, badge: str, blocks: tuple[Block, ...]) -> Card:
        return Card(badge, PERIODS[self.period], self.subtitle, blocks)


def frame_of(
    period: str, now: datetime, tz: ZoneInfo, without: frozenset[int] = frozenset()
) -> Frame:
    today = now.astimezone(tz).date()
    return Frame(
        period,
        span_of(period, now, tz, without),
        same_time_before(period, now, tz, without),
        chart_days(period, today),
        subtitle(period, today),
        tz,
    )


async def counted_frame(ctx: Ctx, period: str, now: datetime) -> Frame:
    """The period of a card, as `counted` counts it: without the admins."""
    return frame_of(period, now, ctx.config.tz, (await counted(ctx, period, now)).without)


@dataclass(frozen=True)
class Look:
    """Whether the screen goes with its picture, and the callback that switches it."""

    picture: bool
    call: str

    @property
    def button(self) -> BtnSpec:
        return cb("📄 Текстом" if self.picture else "🖼 Картинкой", self.call)


async def look_of(ctx: Ctx, data: AdmCb) -> Look:
    """The admin's look; the switch button (action `LOOK`) turns it over first. The screen is
    shown again with everything else as it was."""
    key = TEXT_ONLY.format(ctx.user_id)
    text_only = await ctx.uow.settings.get_bool(key)
    if data.action == LOOK:
        text_only = not text_only
        await ctx.uow.settings.set(key, "1" if text_only else "0")
        await ctx.uow.commit()
    return Look(not text_only, adm(data.section, LOOK, data.item_id, data.page, data.value))


def fits(text: str) -> bool:
    """The text can go under a photo."""
    return len(text.encode("utf-16-le")) // 2 <= CAPTION_LIMIT


async def card_media(card: Card) -> Media:
    """The card as the screen's picture: drawn and uploaded once for the same numbers."""
    key = card.key("stats")
    file_id = uploads.known(key)
    if file_id is not None:
        return Media(file_id)
    return Media(key, upload=await asyncio.to_thread(render, card))


async def dress(
    look: Look,
    screen: Rendered,
    make: Callable[[], Awaitable[Card]],
    short: str | None = None,
) -> Rendered:
    """The screen with its picture. A text too long for a photo gives way to `short` (the
    head of the screen: the numbers are on the picture and the buttons), or, with no `short`,
    the screen goes as text."""
    if not look.picture:
        return screen
    dressed = screen
    if not fits(screen.text):
        if short is None or not fits(short):
            return screen
        dressed = replace(screen, text=short, entities=[])
    try:
        media = await card_media(await make())
    except (OSError, ValueError) as error:
        log.warning("stats: the card was not drawn, the screen goes as text: %s", error)
        return screen
    return replace(dressed, media=media)

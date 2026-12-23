"""«📊 Статистика»: one compact screen, with a picture of its numbers over it (stats_card.py,
which also registers the section; «📄 Текстом» leaves the picture out, stats_picture.py). People and revenue are always shown; under them are the
sections (revenue, videos, games, new people, active people, everyone who came, promo codes, the funnel, the site) as
buttons with their numbers for the period the period buttons pick. A section opens its list (stats_*.py).
A period is whole days of shop time: «Сегодня» from 00:00, «Вчера» the day before it, «7 дней»
today and the six days before, «30 дней» today and the twenty-nine before.
The admins are in none of the numbers: they only check the shop (`counted`)."""

from collections.abc import Callable
from datetime import UTC, date, datetime, time, timedelta, tzinfo

from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.repos.span import Span
from shop_bot.repos.stats import Money
from shop_bot.services import admins, day_visits
from shop_bot.services.commands import bot_username
from shop_bot.services.pricing import usd
from shop_bot.services.render import BtnSpec, Rendered, Rows

PERIODS = {"today": "Сегодня", "yday": "Вчера", "d7": "7 дней", "d30": "30 дней", "all": "Всего"}
# The first day of a period, counted back from today; «Всего» has none.
DAYS_BACK = {"today": 0, "yday": 1, "d7": 6, "d30": 29}
# Five buttons in one row are too narrow on a phone: the days, then the longer periods.
PERIOD_ROWS = (("today", "yday"), ("d7", "d30", "all"))
GOODS = (
    ("video", "🎬 Видео"),
    ("full_access", "💎 Полный доступ"),
    ("game_tries", "🍀 Попытки"),
    ("premium", "💎 Премиум"),
    ("game_stars", "🌟 Звёзды игр"),  # the game wallet's top-ups (services/games/wallet.py)
)
SOURCES_SHOWN = 5
LEGEND = "🆕 новые"
CAME = "👣 Заходили"


def midnight(day: date, tz: tzinfo) -> datetime:
    """00:00 of a shop day as the database keeps it (naive UTC). Taken from the calendar, so
    a day of a clock change is 23 or 25 hours long, as it really is."""
    return datetime.combine(day, time(), tzinfo=tz).astimezone(UTC).replace(tzinfo=None)


def span_of(period: str, now: datetime, tz: tzinfo, without: frozenset[int] = frozenset()) -> Span:
    """The period as a span of time: from 00:00 of its first day; «Вчера» ends at 00:00 today,
    the others have no end; «Всего» has no bounds. `without`: whose rows it leaves out."""
    if period not in DAYS_BACK:
        return Span(without=without)
    today = now.astimezone(tz).date()
    until = midnight(today, tz) if period == "yday" else None
    return Span(midnight(today - timedelta(days=DAYS_BACK[period]), tz), until, without)


async def counted(ctx: Ctx, period: str, now: datetime) -> Span:
    """The period as every screen of the statistics counts it: without the admins."""
    return span_of(period, now, ctx.config.tz, await admins.own(ctx.uow, ctx.config))


def previous_span(
    period: str, now: datetime, tz: tzinfo, without: frozenset[int] = frozenset()
) -> Span | None:
    """The period of the same length just before this one: «Сегодня» → yesterday, «Вчера» →
    the day before, «7 дней» → the seven days before them; «Всего» has none."""
    if period not in DAYS_BACK:
        return None
    first = now.astimezone(tz).date() - timedelta(days=DAYS_BACK[period])
    length = 1 if period == "yday" else DAYS_BACK[period] + 1
    return Span(midnight(first - timedelta(days=length), tz), midnight(first, tz), without)


def period_rows(make: Callable[[str], str], period: str) -> Rows:
    """«Сегодня Вчера» over «7 дней 30 дней Всего», the current period ticked."""
    return [[_period_button(make, key, period) for key in row] for row in PERIOD_ROWS]


def _period_button(make: Callable[[str], str], key: str, period: str) -> BtnSpec:
    label = PERIODS[key]
    return cb(f"✅ {label}" if key == period else label, make(key))


def money(amount: Money) -> str:
    """«⭐ 80 💵 $2.50»: Stars and dollars, told apart by their signs."""
    return f"⭐ {amount.stars} 💵 {usd(amount.cents)}"


def period_line(period: str, new: int | None, amount: Money) -> str:
    """«📅 7 дней 🆕 12 ⭐ 80 💵 $1»: one period of the screen; `new` is None for «Всего»
    (the users of all time are already in the line above). The money needs no mark of its own:
    the Stars and the dollars say what it is."""
    joined = "" if new is None else f" 🆕 {new}"
    return f"📅 {PERIODS[period]}{joined} {money(amount)}"


async def _period_lines(ctx: Ctx, now: datetime) -> list[str]:
    lines = []
    for key in PERIODS:
        span = await counted(ctx, key, now)
        new = None if key == "all" else await ctx.uow.stats.users_in(span)
        found = await ctx.uow.stats.revenue(span)
        lines.append(period_line(key, new, sum(found.values(), Money())))
    return [*lines, LEGEND]


def drill(target: str, period: str) -> str:
    """A section of the statistics, opened for the period."""
    return adm(target, "list", 0, 1, period)


def came_note(since: datetime, tz: tzinfo) -> str:
    """From which day it is known who came: the days before it are unknown, not empty."""
    day = since.replace(tzinfo=UTC).astimezone(tz)
    return f"{CAME.split()[0]} Заходы считаются с {day:%d.%m.%Y}, раньше данных нет"


async def _came_label(ctx: Ctx, span: Span) -> str:
    """«👣 Заходили 40 🔁 Вернулись 25»: everyone who came, unlike «🔥 Активные», who played or
    paid."""
    if day_visits.unknown(span, await day_visits.recorded_since(ctx.uow)):
        return f"{CAME}: нет данных"
    found = await day_visits.came_in(ctx.uow, span, ctx.config.tz)
    return f"{CAME} {found.people} 🔁 Вернулись {found.returned}"


async def _drill_rows(ctx: Ctx, period: str, now: datetime) -> Rows:
    """The sections with their numbers for the period. Each number comes from the same
    function the section's list is checked against (repos/stats.py)."""
    stats, span = ctx.uow.stats, await counted(ctx, period, now)
    revenue = sum((await stats.revenue(span)).values(), Money())
    free, paid = await stats.plays(span)
    counts = {
        "videos": await stats.videos_issued(span),
        "games": free + paid,
        "new": await stats.users_in(span),
        "promo": await stats.promo_uses(span),
        "active": await stats.active_users(span),
    }
    return [
        [cb(f"💰 Выручка {money(revenue)}", drill("st_cash", period))],
        [
            cb(f"🎬 Видео {counts['videos']}", drill("st_vid", period)),
            cb(f"🎮 Игры {counts['games']}", drill("st_game", period)),
        ],
        [
            cb(f"👥 Новые {counts['new']}", drill("st_new", period)),
            cb(f"🔥 Активные {counts['active']}", drill("st_act", period)),
        ],
        [cb(await _came_label(ctx, span), drill("st_came", period))],
        [
            cb(f"🏷 Промокоды {counts['promo']}", drill("st_promo", period)),
            cb("🌐 Сайт", drill("st_site", period)),
        ],
        [cb("📈 Воронка", drill("st_fun", period)), cb("🎬 Сценарии", drill("st_scn", period))],
    ]


def sources_line(sources: list[tuple[str, int]]) -> str:
    """«🔗 Откуда пришли vk ×2 tg ×1»."""
    return "🔗 Откуда пришли " + " ".join(f"{name} ×{count}" for name, count in sources)


async def _sources_lines(ctx: Ctx, everyone: Span) -> list[str]:
    name = await bot_username(ctx.bot)
    lines = [f"🔗 Метка в ссылке t.me/{name}?start=vk_october"]
    sources = await ctx.uow.stats.sources_in(everyone, SOURCES_SHOWN)
    if sources:
        lines.append(sources_line(sources))
    return lines


OLD_TEXT_MODE = ".t"  # how buttons of older messages asked for text only: now a setting


def period_of(value: str) -> str:
    """The period of the screen's callback value; «d7.t» of an older message is «d7»."""
    period = value.removesuffix(OLD_TEXT_MODE)
    return period if period in PERIODS else "today"


async def stats_text(ctx: Ctx, period: str, look: BtnSpec) -> Rendered:
    """The screen's text and buttons; the picture over it is added by stats_card.py. `look` is
    the button that switches the picture on or off."""
    now = datetime.now(UTC)
    everyone = await counted(ctx, "all", now)
    since = await day_visits.recorded_since(ctx.uow)
    details = [f"👇 Подробности 📅 {PERIODS[period]}"]
    if since is not None and day_visits.partial(await counted(ctx, period, now), since):
        details.append(came_note(since, ctx.config.tz))
    blocks = [
        ["📊 Статистика", f"👥 Пользователей {await ctx.uow.stats.users_in(everyone)}"],
        await _period_lines(ctx, now),
        await _sources_lines(ctx, everyone),
        details,
    ]
    periods = period_rows(lambda key: adm("stats", value=key), period)
    bottom = [cb("🔄 Обновить", adm("stats", value=period)), look]
    rows = [*await _drill_rows(ctx, period, now), *periods, bottom]
    return panel("\n\n".join("\n".join(block) for block in blocks), rows)

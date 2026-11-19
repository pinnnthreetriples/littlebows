"""«📊 Статистика»: one compact screen. People and revenue are always shown; under them are the
sections (revenue, videos, games, new people, promo codes, active people) as buttons with their
numbers for the period the period buttons pick. A section opens its list (stats_*.py)."""

from datetime import UTC, datetime, timedelta

from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.stats import Money
from shop_bot.services.commands import bot_username
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows

PERIODS = {"today": "Сегодня", "d7": "7 дней", "d30": "30 дней", "all": "Всего"}
GOODS = (("video", "🎬 Видео"), ("full_access", "💎 Полный доступ"), ("game_tries", "🍀 Попытки"))
SOURCES_SHOWN = 5
LEGEND = "🆕 новые"


def since_of(period: str, now: datetime, tz) -> datetime | None:
    """The start of the period as UTC (what the database stores); None for «Всего». «Сегодня»
    starts at 00:00 shop time, the other periods count back from now."""
    if period == "today":
        midnight = now.astimezone(tz).replace(hour=0, minute=0, second=0, microsecond=0)
        return midnight.astimezone(UTC).replace(tzinfo=None)
    if period in {"d7", "d30"}:
        return now.astimezone(UTC).replace(tzinfo=None) - timedelta(
            days=7 if period == "d7" else 30
        )
    return None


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
        since = since_of(key, now, ctx.config.tz)
        new = None if key == "all" else await ctx.uow.stats.users_since(since)
        found = await ctx.uow.stats.revenue(since)
        lines.append(period_line(key, new, sum(found.values(), Money())))
    return [*lines, LEGEND]


def drill(target: str, period: str) -> str:
    """A section of the statistics, opened for the period."""
    return adm(target, "list", 0, 1, period)


async def _drill_rows(ctx: Ctx, period: str, now: datetime) -> Rows:
    """The sections with their numbers for the period. Each number comes from the same
    function the section's list is checked against (repos/stats.py)."""
    stats, since = ctx.uow.stats, since_of(period, now, ctx.config.tz)
    revenue = sum((await stats.revenue(since)).values(), Money())
    free, paid = await stats.plays(since)
    counts = {
        "videos": await stats.videos_issued(since),
        "games": free + paid,
        "new": await stats.users_since(since),
        "promo": await stats.promo_uses(since),
        "active": await stats.active_users(since),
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
        [cb(f"🏷 Промокоды {counts['promo']}", drill("st_promo", period))],
    ]


def sources_line(sources: list[tuple[str, int]]) -> str:
    """«🔗 Откуда пришли vk ×2 tg ×1»."""
    return "🔗 Откуда пришли " + " ".join(f"{name} ×{count}" for name, count in sources)


async def _sources_lines(ctx: Ctx) -> list[str]:
    name = await bot_username(ctx.bot)
    lines = [f"🔗 Метка в ссылке t.me/{name}?start=vk_october"]
    sources = await ctx.uow.stats.sources(SOURCES_SHOWN)
    if sources:
        lines.append(sources_line(sources))
    return lines


@section("stats")
async def stats_section(ctx: Ctx, data: AdmCb) -> Rendered:
    period = data.value if data.value in PERIODS else "today"
    now = datetime.now(UTC)
    blocks = [
        ["📊 Статистика", f"👥 Пользователей {await ctx.uow.stats.users_since(None)}"],
        await _period_lines(ctx, now),
        await _sources_lines(ctx),
        [f"👇 Подробности 📅 {PERIODS[period]}"],
    ]
    periods = [
        cb(f"✅ {label}" if key == period else label, adm("stats", value=key))
        for key, label in PERIODS.items()
    ]
    refresh = [cb("🔄 Обновить", adm("stats", value=period))]
    rows = [*await _drill_rows(ctx, period, now), periods, refresh]
    return panel("\n\n".join("\n".join(block) for block in blocks), rows)

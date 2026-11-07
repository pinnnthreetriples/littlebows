"""«📊 Статистика»: one compact screen. People and revenue are always shown; the period buttons
pick the period of the lower block (revenue by goods, videos, games, promo codes)."""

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
    return f"⭐ {amount.stars} · {usd(amount.cents)}"


async def _revenue_lines(ctx: Ctx, now: datetime) -> list[str]:
    lines = ["💰 Выручка"]
    for key, label in PERIODS.items():
        found = await ctx.uow.stats.revenue(since_of(key, now, ctx.config.tz))
        lines.append(f"{label}: {money(sum(found.values(), Money()))}")
    return lines


async def _period_lines(ctx: Ctx, period: str, now: datetime) -> list[str]:
    stats, since = ctx.uow.stats, since_of(period, now, ctx.config.tz)
    revenue = await stats.revenue(since)
    free, paid = await stats.plays(since)
    refunded = await stats.refunded_stars(since)
    return [
        f"За период «{PERIODS[period]}»",
        *[f"{label}: {money(revenue.get(kind, Money()))}" for kind, label in GOODS],
        *([f"↩️ Возвращено Stars (не в выручке): ⭐ {refunded}"] if refunded else []),
        f"🎬 Выдано видео: {await stats.videos_issued(since)}",
        f"🎮 Игр: {free + paid} (бесплатных {free}, за попытки {paid})",
        f"🏷 Использовано промокодов: {await stats.promo_uses(since)}",
        f"🔥 Активных (играли или платили): {await stats.active_users(since)}",
    ]


async def _people_lines(ctx: Ctx, now: datetime) -> list[str]:
    stats = ctx.uow.stats
    new = {
        key: await stats.users_since(since_of(key, now, ctx.config.tz))
        for key in ("today", "d7", "d30")
    }
    return [
        f"👥 Пользователей: {await stats.users_since(None)}",
        f"Новых: сегодня {new['today']} · 7 дней {new['d7']} · 30 дней {new['d30']}",
    ]


async def _sources_lines(ctx: Ctx) -> list[str]:
    name = await bot_username(ctx.bot)
    lines = [f"🔗 Метка в ссылке: t.me/{name}?start=vk_october"]
    sources = await ctx.uow.stats.sources(SOURCES_SHOWN)
    if sources:
        lines.append("Откуда пришли: " + ", ".join(f"{s} — {n}" for s, n in sources))
    return lines


@section("stats")
async def stats_section(ctx: Ctx, data: AdmCb) -> Rendered:
    period = data.value if data.value in PERIODS else "today"
    now = datetime.now(UTC)
    blocks = [
        ["📊 Статистика"],
        await _people_lines(ctx, now),
        await _revenue_lines(ctx, now),
        await _period_lines(ctx, period, now),
        await _sources_lines(ctx),
    ]
    buttons = [
        cb(f"✅ {label}" if key == period else label, adm("stats", value=key))
        for key, label in PERIODS.items()
    ]
    rows: Rows = [buttons[:2], buttons[2:], [cb("🔄 Обновить", adm("stats", value=period))]]
    return panel("\n\n".join("\n".join(block) for block in blocks), rows)

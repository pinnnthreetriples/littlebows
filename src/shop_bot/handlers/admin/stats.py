from datetime import UTC, datetime, timedelta

from shop_bot.handlers.admin.common import adm, home, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.commands import bot_username
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered

PERIODS = (("За сутки", 1), ("За 7 дней", 7), ("За 30 дней", 30))


def _since(days: int) -> datetime:
    return datetime.now(UTC).replace(tzinfo=None) - timedelta(days=days)


async def _period_lines(ctx: Ctx, label: str, days: int) -> list[str]:
    stats = ctx.uow.stats
    since = _since(days)
    users = await stats.users_since(since)
    orders, revenue = await stats.orders_since(since)
    topups = await stats.topups_since(since)
    return [
        f"{label}:",
        f"  новых покупателей {users}, покупок {orders} на {usd(revenue)}",
        f"  пополнений на {usd(topups)}",
    ]


@section("stats")
async def stats_section(ctx: Ctx, data: AdmCb) -> Rendered:
    lines = [f"Всего покупателей: {await ctx.uow.stats.users_since(None)}", ""]
    for label, days in PERIODS:
        lines += await _period_lines(ctx, label, days)
    top = await ctx.uow.stats.top_products(_since(30))
    if top:
        lines += ["", "Популярные товары за 30 дней:"]
        lines += [f"  {name} — {count}" for name, count in top]
    sources = await ctx.uow.stats.sources()
    lines += [
        "",
        "Рекламные ссылки: добавьте метку после start=, например",
        f"t.me/{await bot_username(ctx.bot)}?start=vk_october",
    ]
    if sources:
        lines += ["Откуда пришли покупатели:"] + [f"  {s} — {n}" for s, n in sources]
    return panel("\n".join(lines), [[cb("🔄 Обновить", adm("stats"))], [cb("⬅️ Назад", home())]])

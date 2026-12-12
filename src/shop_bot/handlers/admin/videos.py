"""«🎬 Видео»: a summary of the archive, the channels and the beginners' offer, and the way in
to each section. Nothing here asks Telegram anything, so it opens at once."""

from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.video_starter import CHANNEL, COUNT, ENABLED
from shop_bot.services import admins
from shop_bot.services.channel_posts import CHANNEL_KEY, PREMIUM_CHANNEL
from shop_bot.services.errors import Notice
from shop_bot.services.identity import is_discord
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.video_counts import values

# The owner's numbers on the regular videos screen (services/video_counts.py), one row each.
COUNT_LABELS = {
    "today": "🔥 Купили сегодня",
    "bought": "🛒 Купили за месяц",
    "stock": "🗃 В наличии",
}


def _state(channel: str) -> str:
    return "подключён" if channel else "не подключён"


async def card_panel(ctx: Ctx) -> Rendered:
    settings = ctx.uow.settings
    orders, revenue = await ctx.uow.videos.sold()
    enabled = "включено" if await settings.get_bool(ENABLED) else "выключено"
    channels = (
        f"📺 Каналы: основной {_state(await settings.get(CHANNEL_KEY))}, "
        f"новичков {_state(await settings.get(CHANNEL))}"
    )
    premium: list[str] = []
    on = await settings.get_bool("premium_sales")
    if not is_discord(ctx.user_id):  # the Discord panel shows this card without premium
        channels += f", премиум {_state(await settings.get(PREMIUM_CHANNEL))}"
        copies, money = await ctx.uow.premium.sold()
        premium = [
            f"💎 Премиум-видео: {await ctx.uow.videos.premium_count()} · продано {copies} "
            f"на {usd(money)}",
            f"💎 Продажи премиума: {'включены' if on else 'выключены'}",
        ]
    text = "\n".join(
        [
            "🎬 Видео",
            "",
            f"📦 Архив: {await ctx.uow.videos.count()} · продано {orders} на {usd(revenue)}",
            channels,
            f"🌱 Новичкам: {enabled}, по {await settings.get_int(COUNT)}",
            *premium,
        ]
    )
    rows = [
        [cb("📦 Архив", adm("video_archive")), cb("📺 Каналы", adm("video_sources"))],
        [cb("🌱 Новичкам", adm("video_starter")), cb("💲 Цены", adm("video_prices"))],
        [cb("🚚 Доставка", adm("video_delivery"))],
    ]
    if not is_discord(ctx.user_id):
        rows += await count_rows(ctx)
        rows.append([cb("💎 Премиум", adm("premium"))])
    if not is_discord(ctx.user_id) and admins.is_main(ctx.config, ctx.user_id):
        label, action = (
            ("⏸ Выключить продажи премиума", "premium_off")
            if on
            else ("▶️ Включить продажи премиума", "premium_on")
        )
        rows.append([cb(label, adm("videos", action))])
    return panel(text, rows)


async def count_rows(ctx: Ctx) -> Rows:
    shown = await values(ctx.uow)
    return [
        [cb(f"{label}: {shown[name] or 'не задано'}", adm("video_counts", "set", value=name))]
        for name, label in COUNT_LABELS.items()
    ]


@section("videos")
async def videos_section(ctx: Ctx, data: AdmCb) -> Rendered:
    """Every action of an older version of this screen opens the summary too."""
    if data.action in ("premium_on", "premium_off"):
        await switch_premium_sales(ctx, data.action == "premium_on")
    return await card_panel(ctx)


async def switch_premium_sales(ctx: Ctx, on: bool) -> None:
    """The emergency switch to the state asked for (a double tap in an emergency cannot turn
    sales back on): off stops new holds, copies already held or paid are still given."""
    if not admins.is_main(ctx.config, ctx.user_id):
        raise Notice("Продажи премиума переключает только главный админ.")
    await ctx.uow.settings.set("premium_sales", "1" if on else "0")
    await ctx.uow.commit()

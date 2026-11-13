"""«🎬 Видео»: a summary of the archive, the channels and the beginners' offer, and the way in
to each section. Nothing here asks Telegram anything, so it opens at once."""

from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.video_starter import CHANNEL, COUNT, ENABLED
from shop_bot.services.channel_posts import CHANNEL_KEY
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered


def _state(channel: str) -> str:
    return "подключён" if channel else "не подключён"


async def card_panel(ctx: Ctx) -> Rendered:
    settings = ctx.uow.settings
    orders, revenue = await ctx.uow.videos.sold()
    enabled = "включено" if await settings.get_bool(ENABLED) else "выключено"
    text = "\n".join(
        [
            "🎬 Видео",
            "",
            f"📦 Архив: {await ctx.uow.videos.count()} · продано {orders} на {usd(revenue)}",
            f"📺 Каналы: основной {_state(await settings.get(CHANNEL_KEY))}, "
            f"новичков {_state(await settings.get(CHANNEL))}",
            f"🌱 Новичкам: {enabled}, по {await settings.get_int(COUNT)}",
        ]
    )
    rows = [
        [cb("📦 Архив", adm("video_archive")), cb("📺 Каналы", adm("video_sources"))],
        [cb("🌱 Новичкам", adm("video_starter")), cb("💲 Цены", adm("video_prices"))],
        [cb("🚚 Доставка", adm("video_delivery"))],
    ]
    return panel(text, rows)


@section("videos")
async def videos_section(ctx: Ctx, _data: AdmCb) -> Rendered:
    """Every action of an older version of this screen opens the summary too."""
    return await card_panel(ctx)

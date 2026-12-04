"""Screens of «🎬 Видео › Каналы › Премиум»: the channel, what it holds, and the confirmation."""

from shop_bot.handlers.admin.common import panel
from shop_bot.handlers.admin.video_channel_info import ChannelInfo, channel_info
from shop_bot.handlers.admin.video_sources_view import channel_lines, route, videos_word
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.repos.video_channel_sources import PromotionRequired
from shop_bot.services.channel_posts import PREMIUM_CHANNEL
from shop_bot.services.render import Rendered
from shop_bot.services.video_starter_scan import has_file

KEPT = (
    "Премиум-видео не попадают в обычную продажу, игры и подборку новичков. При смене или "
    "отключении канала выпуски и купленные видео не меняются."
)


def channel_prompt() -> str:
    return (
        "Перешлите сюда любой пост из премиум-канала или пришлите его ID: -100… либо @username. "
        "Бот должен быть администратором канала. 0 — отключить канал. "
        "Выпуски и купленные видео не меняются."
    )


async def premium_screen(ctx: Ctx, note: str = "") -> Rendered:
    ref = await ctx.uow.settings.get(PREMIUM_CHANNEL)
    holding = await ctx.uow.video_channels.premium_holding()
    lines = [f"{note}🎬 Видео › Каналы › Премиум", "", *channel_lines(await channel_info(ctx, ref))]
    if ref:
        ready = sum(1 for video in holding.in_channel if has_file(video))
        lines += ["", f"🎞 Видео канала: {len(holding.in_channel)} · готовы к выдаче: {ready}"]
    if holding.former:
        lines.append(f"🗂 Из прежних каналов: {holding.former}")
    if holding.held_back:
        lines.append(f"⚠️ Стоят в подборке новичков, роль не изменена: {holding.held_back}")
    lines += ["", KEPT]
    label = "🔁 Сменить канал" if ref else "➕ Подключить канал"
    rows = [[cb(label, route("premium_change"))], [cb("⬅️ Каналы", route())]]
    return panel("\n".join(lines), rows)


def promotion_confirm(info: ChannelInfo, found: PromotionRequired) -> Rendered:
    """What connecting a channel that already holds ordinary videos does, before it is done."""
    lines = [
        "🎬 Видео › Каналы › Премиум › Подключение",
        "",
        f"💎 Подключить премиум-канал {info.name}?",
        "",
    ]
    if found.promotable:
        lines += [
            f"Сейчас в обычном архиве: {videos_word(found.promotable)} этого канала. "
            "Они станут премиум и уйдут из обычной продажи.",
            "Уже выданные покупателям видео у них сохранятся.",
        ]
    if found.blocked:
        lines += [
            "",
            f"⚠️ Ещё {videos_word(found.blocked)} стоят в подборке новичков: их роль не "
            "изменится, пока они там.",
        ]
    rows = [
        [cb("✅ Подтвердить", route("premium_apply", found.channel))],
        [cb("Отмена", route("premium_channel"))],
    ]
    return panel("\n".join(lines), rows)

"""«🎬 Видео › Каналы › Премиум»: connect, change or disconnect the premium channel."""

from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import finish_input, on_input
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.video_channel_info import channel_info, channel_input
from shop_bot.handlers.admin.video_channels import set_channel
from shop_bot.handlers.admin.video_premium_view import (
    channel_prompt,
    premium_screen,
    promotion_confirm,
)
from shop_bot.handlers.admin.video_sources_view import route
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.video_channel_sources import PromotionRequired
from shop_bot.services.channel_posts import PREMIUM_CHANNEL
from shop_bot.services.errors import Notice
from shop_bot.services.identity import is_discord
from shop_bot.services.render import Rendered


def telegram_only(ctx: Ctx) -> None:
    if is_discord(ctx.user_id):
        raise Notice("Премиум-видео настраиваются в Telegram.")


async def save(ctx: Ctx, raw: str, *, confirm: bool = False) -> Rendered:
    """Saves the premium channel; a channel that holds ordinary videos asks first."""
    telegram_only(ctx)
    try:
        await set_channel(ctx, raw, PREMIUM_CHANNEL, confirm=confirm)
    except PromotionRequired as found:
        return promotion_confirm(await channel_info(ctx, found.channel), found)
    await ctx.uow.commit()  # the screen asks Telegram about the channel
    return await premium_screen(ctx, "✅ Сохранено.\n\n")


async def show_premium(ctx: Ctx, _data: AdmCb) -> Rendered:
    telegram_only(ctx)
    return await premium_screen(ctx)


async def ask_channel(ctx: Ctx, _data: AdmCb) -> Rendered:
    telegram_only(ctx)
    return await ask(ctx, "video_premium", channel_prompt(), route("premium_channel"))


async def apply_channel(ctx: Ctx, data: AdmCb) -> Rendered:
    return await save(ctx, data.value, confirm=True)


@on_input("video_premium")
async def on_premium_value(message: Message, ctx: Ctx, _payload: dict[str, Any]) -> None:
    screen = await save(ctx, channel_input(message))
    await finish_input(ctx)
    await show(message, screen, ctx)

"""Captures new video posts in Telegram channels and adds them to the video archive."""

import logging

from aiogram import Bot, F, Router
from aiogram.types import Message

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services.channel_posts import CHANNEL_KEY, ChannelVideo, is_channel_video
from shop_bot.services.notify import to_admins

logger = logging.getLogger(__name__)


def register(root: Router) -> None:
    router = Router(name="channel_posts")
    router.channel_post.register(on_channel_post, F.video | F.document)
    router.edited_channel_post.register(on_channel_post, F.video | F.document)
    root.include_router(router)


async def on_channel_post(message: Message, uow: Uow, bot: Bot, config: Settings) -> None:
    """When a video is posted to a connected channel, saves its link into the archive."""
    chat = message.chat
    if not chat or not is_channel_video(message):
        return
    chat_num = str(chat.id).removeprefix("-100")
    saved_channel = await uow.settings.get(CHANNEL_KEY)
    starter_channel = await uow.settings.get(CHANNEL)
    references = (str(chat.id), chat_num, f"@{chat.username}".lower())
    if not any(value and value.lower() in references for value in (saved_channel, starter_channel)):
        return
    await uow.commit()

    media = message.video or message.document
    if media is None:
        return
    added = await uow.videos.capture(
        ChannelVideo(
            chat.id,
            message.message_id,
            chat.username,
            media.file_id,
            media.file_unique_id,
            "video" if message.video else "document",
        )
    )
    await uow.commit()
    if added:
        await uow.commit()
        count = await uow.videos.count()
        title = chat.title or str(chat.id)
        logger.info(
            "Captured video from channel %s: message %s (archive: %s)",
            chat.id,
            message.message_id,
            count,
        )
        await to_admins(
            uow,
            bot,
            config,
            f"🎬 Новое видео из канала «{title}» добавлено в архив (пост №{message.message_id}). "
            f"Обычный архив: {count}. Первые видео настраиваются отдельно в админке.",
        )

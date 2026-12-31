"""Captures new video posts in Telegram channels and adds them to the video archive."""

import logging

from aiogram import Bot, F, Router
from aiogram.types import Chat, Message

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_capture import CaptureResult
from shop_bot.repos.video_roles import PREMIUM
from shop_bot.services.channel_posts import ChannelVideo, channel_video, is_channel_video
from shop_bot.services.notify import to_admins
from shop_bot.services.premium_draft import ensure_draft

logger = logging.getLogger(__name__)


def register(root: Router) -> None:
    router = Router(name="channel_posts")
    router.channel_post.register(on_channel_post, F.video | F.document)
    router.edited_channel_post.register(on_channel_post, F.video | F.document)
    root.include_router(router)


async def on_channel_post(message: Message, uow: Uow, bot: Bot, config: Settings) -> None:
    """When a video is posted to a connected channel, saves it under that channel's role."""
    chat = message.chat
    if not chat or not is_channel_video(message):
        return
    await uow.commit()
    source = await uow.video_channels.route(chat.id, chat.username)
    if source is None:
        await uow.commit()
        return
    video = channel_video(message, chat.id, message.message_id, chat.username)
    if video is None:
        return
    result = await uow.videos.capture_post(video)
    await uow.commit()
    if result.skipped:
        return
    title = chat.title or str(chat.id)
    if source == PREMIUM:
        if result.blocked:
            await to_admins(uow, bot, config, _held_back(title, message.message_id))
        else:
            await _premium_post(uow, bot, config, chat, video, result)
    elif result.role == PREMIUM:
        await _premium_post(uow, bot, config, chat, video, result)
    elif result.created:
        await _archive_post(uow, bot, config, chat, message.message_id)


async def _first_conflict(uow: Uow, result: CaptureResult) -> bool:
    """True once for a video whose copy was not merged: edits and reposts do not repeat it."""
    if not result.conflict:
        return False
    key = f"premium_conflict_{result.link_id}"
    if await uow.settings.get(key):
        return False
    await uow.settings.set(key, "1")
    return True


async def _premium_post(
    uow: Uow, bot: Bot, config: Settings, chat: Chat, video: ChannelVideo, result: CaptureResult
) -> None:
    """A premium video never reaches the ordinary archive or its counters. Its draft offer is made
    here; edits of a known post and reposts of a file that already has an offer stay silent."""
    drafted = result.link_id is not None and await ensure_draft(uow, video, result.link_id)
    clash = await _first_conflict(uow, result)
    await uow.commit()
    lines = []
    if drafted or result.created:
        logger.info("Premium video from channel %s: message %s", chat.id, video.message_id)
        head = (
            f"💎 Новое премиум-видео из «{chat.title or chat.id}» (пост №{video.message_id}) "
            "добавлено, в обычную продажу оно не попадает."
        )
        lines.append(
            head
            + (
                " Черновик выпуска создан: задайте цену и тираж в «Видео › Премиум»."
                if drafted
                else ""
            )
        )
    if clash:
        lines.append(
            "⚠️ У копии этого файла уже есть свой выпуск: копии не слиты, проверьте выпуски."
        )
    if result.promoted:
        lines.append(
            "⚠️ Этот файл уже был в обычном архиве: он стал премиум и ушёл из обычной продажи. "
            "Уже выданные покупателям копии сохранены."
        )
    if lines:
        await to_admins(uow, bot, config, "\n".join(lines))


def _held_back(title: str, message_id: int) -> str:
    return (
        f"⚠️ Видео из премиум-канала «{title}» (пост №{message_id}) стоит в подборке новичков: "
        "роль не изменена, выпуск не создан. Уберите его из подборки и повторите."
    )


async def _archive_post(uow: Uow, bot: Bot, config: Settings, chat: Chat, message_id: int) -> None:
    count = await uow.videos.count()
    title = chat.title or str(chat.id)
    logger.info(
        "Captured video from channel %s: message %s (archive: %s)", chat.id, message_id, count
    )
    await to_admins(
        uow,
        bot,
        config,
        f"🎬 Новое видео из канала «{title}» добавлено в архив (пост №{message_id}). "
        f"Обычный архив: {count}. Первые видео настраиваются отдельно в админке.",
        replace="archive_post",  # only the newest notice stays in the chat
    )

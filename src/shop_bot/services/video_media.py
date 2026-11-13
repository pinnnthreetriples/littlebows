"""Install cached media into a persistent message slot so retries do not duplicate videos."""

from aiogram import Bot
from aiogram.types import InlineKeyboardMarkup, InputMediaDocument, InputMediaVideo

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_aliases import normalize, targets
from shop_bot.services.channel_posts import parse_post
from shop_bot.services.i18n import t


async def send(bot: Bot, uow: Uow, row: VideoDelivery, user_id: int) -> int | None:
    link = await uow.session.get(VideoLink, row.link_id) if row.link_id else None
    if link is None:
        link = (await targets(uow.session, [row.url])).get(normalize(row.url))
    if row.link_id is None and link is not None:
        row.link_id = link.id
    if not row.file_id and link and link.file_id:
        row.file_id, row.media_kind = link.file_id, link.media_kind
    await uow.commit()
    if row.file_id:
        return await _cached(bot, uow, row, user_id)
    parsed = parse_post(row.url)
    if parsed is None:
        raise ValueError("Delivery source is not a channel post")
    message = await bot.copy_message(
        user_id,
        parsed[0],
        parsed[1],
        caption=t("🎬 Ваше видео"),
        caption_entities=[],
        reply_markup=InlineKeyboardMarkup(inline_keyboard=[]),
        protect_content=True,
        request_timeout=30,
    )
    return message.message_id


async def _cached(bot: Bot, uow: Uow, row: VideoDelivery, user_id: int) -> int | None:
    file_id = row.file_id
    if file_id is None:
        raise ValueError("Cached delivery has no Telegram file ID")
    if row.slot_message_id is None:
        message = await bot.send_message(
            user_id, t("Готовим ваше видео…"), protect_content=True, request_timeout=30
        )
        row.slot_message_id = message.message_id
        await uow.commit()
        return None
    # The same caption as a copied post gets, so every delivered video looks alike.
    caption = t("🎬 Ваше видео")
    media = (
        InputMediaDocument(media=file_id, caption=caption)
        if row.media_kind == "document"
        else InputMediaVideo(media=file_id, caption=caption)
    )
    await bot.edit_message_media(
        media=media, chat_id=user_id, message_id=row.slot_message_id, request_timeout=30
    )
    return row.slot_message_id

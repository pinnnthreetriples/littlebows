"""Durably queued external video links use the same claim and ordering as Telegram media."""

from html import escape

from aiogram import Bot
from aiogram.types import BufferedInputFile, LinkPreviewOptions

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import t


def uses_slot(row: VideoDelivery) -> bool:
    return row.media_kind == "external" and len(escape(row.url).encode("utf-16-le")) <= 7800


async def send(bot: Bot, uow: Uow, row: VideoDelivery, user_id: int) -> int | None:
    await uow.commit()  # no connection is held while Telegram answers
    caption = t("Заказ №{id}", id=row.order_id)
    text = f"{caption}\n{escape(row.url)}"
    if uses_slot(row):
        if row.slot_message_id is None:
            message = await bot.send_message(
                user_id, t("Готовим твоё видео…"), protect_content=True, request_timeout=30
            )
            row.slot_message_id = message.message_id
            await uow.commit()
            return None
        await bot.edit_message_text(
            text,
            chat_id=user_id,
            message_id=row.slot_message_id,
            link_preview_options=LinkPreviewOptions(is_disabled=True),
            request_timeout=30,
        )
        return row.slot_message_id
    else:
        document = BufferedInputFile(row.url.encode(), filename=f"order-{row.order_id}.txt")
        message = await bot.send_document(
            user_id, document, caption=caption, protect_content=True, request_timeout=30
        )
    return message.message_id

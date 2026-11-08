"""Persistent per-video delivery. Ambiguous network outcomes require reconciliation."""

import logging
from datetime import timedelta
from uuid import uuid4

from aiogram import Bot
from aiogram.exceptions import (
    TelegramAPIError,
    TelegramBadRequest,
    TelegramNetworkError,
    TelegramRetryAfter,
    TelegramServerError,
)

from shop_bot.config import Settings
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.redact import mask
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notify import to_admins
from shop_bot.services.video_media import send as send_video

logger = logging.getLogger(__name__)


class DeliveryPending(Notice):
    def __init__(self) -> None:
        super().__init__(t("Оплата сохранена. Видео отправляются; заказ не потерян."))


async def _attempt(uow: Uow, bot: Bot, row: VideoDelivery, user_id: int, token: str) -> None:
    try:
        message_id = await send_video(bot, uow, row, user_id)
    except TelegramRetryAfter as error:
        await _failed(uow, row, token, str(error), max(1, error.retry_after))
    except (TelegramNetworkError, TelegramServerError, TimeoutError, OSError) as error:
        await _failed(uow, row, token, str(error), 30, uncertain=not bool(row.file_id))
    except TelegramBadRequest as error:
        if row.file_id and row.slot_message_id and "message is not modified" in str(error).lower():
            await _succeeded(uow, row, token, row.slot_message_id)
        else:
            await _failed(uow, row, token, str(error), 300)
    except TelegramAPIError as error:
        await _failed(uow, row, token, str(error), min(3600, 30 * 2 ** min(row.attempts, 7)))
    else:
        await _succeeded(uow, row, token, message_id)
    await uow.deliveries.complete(row.order_id)
    await uow.commit()


async def _succeeded(uow: Uow, row: VideoDelivery, token: str, message_id: int | None) -> None:
    values = dict(
        status="pending" if message_id is None else "sent",
        last_error="",
        sent_message_id=message_id,
        next_attempt_at=utc_now() + timedelta(seconds=1),
    )
    await uow.deliveries.finish(row.id, token, **values)
    await uow.commit()


async def _failed(
    uow: Uow, row: VideoDelivery, token: str, error: str, delay: int = 0, uncertain: bool = False
) -> None:
    logger.warning("Video delivery %s: %s", row.id, error)
    await uow.deliveries.finish(
        row.id,
        token,
        status="uncertain" if uncertain else "pending",
        last_error=mask(error)[:512],
        next_attempt_at=utc_now() + timedelta(seconds=delay),
    )
    await uow.commit()


async def run(uow: Uow, bot: Bot, order_id: int | None = None, item_id: int | None = None) -> None:
    ids = [item_id] if item_id is not None else await uow.deliveries.ids(utc_now(), order_id)
    for delivery_id in ids:
        row = await uow.deliveries.get(delivery_id)
        if row is None:
            continue
        if row.status == "sending":
            if row.started_at is not None and row.started_at < utc_now() - timedelta(minutes=5):
                await _failed(
                    uow,
                    row,
                    row.token or "",
                    "Ответ Telegram не сохранён после сбоя.",
                    uncertain=not bool(row.file_id),
                )
            continue
        token = uuid4().hex
        await uow.commit()
        if not await uow.deliveries.claim(delivery_id, utc_now(), token):
            await uow.commit()
            continue
        await uow.commit()
        row = await uow.deliveries.get(delivery_id)
        order = await uow.orders.get(row.order_id) if row else None
        if row is not None and order is not None:
            await _attempt(uow, bot, row, order.user_id, token)


async def alert(uow: Uow, bot: Bot, config: Settings) -> None:
    now = utc_now()
    for row in await uow.deliveries.problems(unalerted=True):
        if row.alerted_at or (
            row.status != "uncertain" and row.created_at > now - timedelta(minutes=10)
        ):
            continue
        delivered = await to_admins(
            uow,
            bot,
            config,
            f"⚠️ Доставка видео №{row.id}, заказ №{row.order_id}: {row.status}. "
            "Проверьте раздел «Видео → Доставка». "
            "Для спорной отправки сначала проверьте чат покупателя.",
        )
        if delivered:
            row.alerted_at = now
        await uow.commit()

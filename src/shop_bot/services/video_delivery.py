"""Persistent per-video delivery. Ambiguous network outcomes require reconciliation."""

import logging
import math
from datetime import timedelta
from uuid import uuid4

from aiogram import Bot
from aiogram.exceptions import (
    TelegramAPIError,
    TelegramBadRequest,
    TelegramForbiddenError,
    TelegramNetworkError,
    TelegramRetryAfter,
    TelegramServerError,
)

from shop_bot.config import Settings
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.redact import mask
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_delivery import UNKNOWN_OUTCOME
from shop_bot.repos.video_delivery_admin import mark_alerted, postpone, reminders
from shop_bot.services.delivery_alert import describe
from shop_bot.services.errors import Notice
from shop_bot.services.external_video import send as send_external
from shop_bot.services.external_video import uses_slot as external_slot
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notify import to_admins
from shop_bot.services.video_media import send as send_video

logger = logging.getLogger(__name__)
AFTER_A_BUG = timedelta(seconds=30)  # a delivery the bot broke on lets the others go first
# Telegram's refusals that are about the buyer, not about the source channel or the bot's rights.
STUCK_AFTER = 5  # tries of a request Telegram keeps rejecting before a person is asked
GONE = ("blocked by the user", "user is deactivated", "can't initiate conversation")


class DeliveryPending(Notice):
    def __init__(self) -> None:
        super().__init__(t("Оплата сохранена. Видео отправляются; заказ не потерян."))


async def _attempt(uow: Uow, bot: Bot, row: VideoDelivery, user_id: int, token: str) -> None:
    try:
        message_id = await _sender(row)(bot, uow, row, user_id)
    except TelegramRetryAfter as error:
        await _failed(uow, row, token, str(error), max(1, math.ceil(error.retry_after)))
    except (TelegramNetworkError, TelegramServerError, TimeoutError, OSError) as error:
        await _lost(uow, row, token, str(error), bool(row.file_id or external_slot(row)))
    except TelegramBadRequest as error:
        await _bad_request(uow, row, token, error)
    except TelegramAPIError as error:
        if isinstance(error, TelegramForbiddenError) and any(w in str(error) for w in GONE):
            await _park(uow, row, token, user_id, str(error))
        else:
            await _failed(uow, row, token, str(error), min(3600, 30 * 2 ** min(row.attempts, 7)))
    else:
        await _succeeded(uow, row, token, message_id)
    await uow.deliveries.complete(row.order_id)
    await uow.commit()


def _sender(row: VideoDelivery):
    return send_external if row.media_kind == "external" else send_video


async def _park(uow: Uow, row: VideoDelivery, token: str, user_id: int, error: str) -> None:
    """The buyer blocked the bot: nothing of theirs is tried again until they come back
    (repos/video_parking.py), and then at once."""
    await uow.users.mark_blocked([user_id])
    await _failed(uow, row, token, error)


async def _succeeded(uow: Uow, row: VideoDelivery, token: str, message_id: int | None) -> None:
    ambiguous = row.last_error.startswith(UNKNOWN_OUTCOME)
    values = dict(
        status="pending" if message_id is None else "sent",
        last_error=row.last_error if message_id is None and ambiguous else "",
        sent_message_id=message_id,
        next_attempt_at=utc_now() + timedelta(seconds=1),
    )
    await uow.deliveries.finish(
        row.id, token, proven_unsent=message_id is None and not ambiguous, **values
    )
    await uow.commit()


async def _bad_request(uow: Uow, row: VideoDelivery, token: str, error: TelegramBadRequest) -> None:
    description = str(error).lower()
    if (
        (row.file_id or external_slot(row))
        and row.slot_message_id
        and "message is not modified" in description
    ):
        await _succeeded(uow, row, token, row.slot_message_id)
    elif (
        (row.file_id or external_slot(row))
        and row.slot_message_id
        and "message to edit not found" in description
    ):
        # The old slot is gone; previous ambiguous edits may still belong in buyer history.
        ambiguous = row.last_error.startswith(UNKNOWN_OUTCOME)
        await uow.deliveries.finish(
            row.id,
            token,
            proven_unsent=not ambiguous,
            slot_message_id=None,
            status="pending" if row.attempts < 10 else "uncertain",
            last_error=(UNKNOWN_OUTCOME if ambiguous else "") + mask(str(error))[:450],
            next_attempt_at=utc_now() + timedelta(seconds=1),
        )
        await uow.commit()
    else:  # e.g. the source post is gone: a few tries, then a person decides
        await _failed(uow, row, token, str(error), 300, stuck=row.attempts >= STUCK_AFTER)


async def _lost(uow: Uow, row: VideoDelivery, token: str, error: str, idempotent: bool) -> None:
    """The answer never came: the video may or may not be in the chat. A slot (a stored file,
    an external link) is safe to repeat. A copied post is repeated once by itself, a minute later
    (at worst the buyer gets that video twice); a second lost answer is left to a person."""
    if idempotent:
        await _failed(uow, row, token, error, 30, ambiguous=bool(row.slot_message_id))
    elif row.last_error.startswith(UNKNOWN_OUTCOME):
        await _failed(uow, row, token, error, uncertain=True)
    else:
        await _failed(uow, row, token, error, 60, ambiguous=True)


async def _failed(
    uow: Uow,
    row: VideoDelivery,
    token: str,
    error: str,
    delay: int = 0,
    uncertain: bool = False,
    ambiguous: bool = False,
    stuck: bool = False,
) -> None:
    """`uncertain`: the video may have arrived, a person checks. `stuck`: it did not arrive and
    retries do not help, a person decides. Both stop the retries and let later videos go."""
    ambiguous = uncertain or ambiguous or row.last_error.startswith(UNKNOWN_OUTCOME)
    logger.warning("Video delivery %s: %s", row.id, error)
    await uow.deliveries.finish(
        row.id,
        token,
        proven_unsent=not uncertain and not ambiguous,
        status="uncertain" if uncertain or stuck else "pending",
        last_error=(UNKNOWN_OUTCOME if ambiguous else "") + mask(error)[:450],
        next_attempt_at=utc_now() + timedelta(seconds=delay),
    )
    await uow.commit()


async def run(uow: Uow, bot: Bot, order_id: int | None = None, item_id: int | None = None) -> None:
    """What is due, or only the order's or the one item. A delivery that breaks never stops the
    others; who asked for an order or an item still gets its error, once the others are done."""
    ids = [item_id] if item_id is not None else await uow.deliveries.ids(utc_now(), order_id)
    first: Exception | None = None
    for delivery_id in ids:
        try:
            await _deliver(uow, bot, delivery_id)
        except Exception as error:
            # Its status stays as committed: once claimed it is "sending", and nobody sends it again
            # before the check for a crash in `_deliver`, five minutes later.
            logger.exception("Video delivery %s broke", delivery_id)
            await uow.rollback()
            now = utc_now()
            await postpone(uow.session, delivery_id, now, now + AFTER_A_BUG)
            await uow.commit()
            first = first or error
    if first is not None and (order_id is not None or item_id is not None):
        raise first


async def _deliver(uow: Uow, bot: Bot, delivery_id: int) -> None:
    row = await uow.deliveries.get(delivery_id)
    if row is None:
        return
    if row.status == "sending":
        if row.started_at is not None and row.started_at < utc_now() - timedelta(minutes=5):
            # A crash after the request: it most likely went through, so never by itself.
            await _failed(
                uow,
                row,
                row.token or "",
                "Ответ Telegram не сохранён после сбоя.",
                uncertain=not bool(row.file_id or external_slot(row)),
                ambiguous=bool((row.file_id or external_slot(row)) and row.slot_message_id),
            )
        return
    token = uuid4().hex
    await uow.commit()
    if not await uow.deliveries.claim(delivery_id, utc_now(), token):
        await uow.commit()
        return
    await uow.commit()
    row = await uow.deliveries.get(delivery_id)
    order = await uow.orders.get(row.order_id) if row else None
    if row is not None and order is not None:
        await _attempt(uow, bot, row, order.user_id, token)


async def alert(uow: Uow, bot: Bot, config: Settings) -> None:
    """One message per order: new problems, and every half an hour the videos that still wait
    for a person (repos/video_delivery_admin.py)."""
    now = utc_now()
    due = await uow.deliveries.problems(unalerted=True, now=now)
    orders: dict[int, list[int]] = {}  # ids, not rows: a rollback expires every loaded row
    for row in [*due, *await reminders(uow.session, now)]:
        orders.setdefault(row.order_id, []).append(row.id)
    for order_id, ids in orders.items():
        try:
            rows = [row for i in ids if (row := await uow.deliveries.get(i)) is not None]
            text, buttons = await describe(uow, order_id, rows)
            told = await to_admins(uow, bot, config, text, buttons)
        except Exception:  # one broken order never stops the others
            logger.exception("The delivery alert of order %s failed", order_id)
            await uow.rollback()
            told = True  # or it would stay first in line: the half-hour reminder tries it again
        if told:
            await mark_alerted(uow.session, ids, now)
        await uow.commit()

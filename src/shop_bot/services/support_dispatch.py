"""Durable support outbox runner; uncertain delivery is never retried automatically."""

import asyncio
import logging
from datetime import UTC, datetime, timedelta
from secrets import randbelow

from aiogram import Bot
from aiogram.exceptions import (
    TelegramAPIError,
    TelegramBadRequest,
    TelegramForbiddenError,
    TelegramNetworkError,
    TelegramRetryAfter,
    TelegramUnauthorizedError,
)
from aiogram.types import InlineKeyboardMarkup
from aiohttp import ClientConnectorError
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.support_dispatch import Delivery, SupportDispatchRepo
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import t, using
from shop_bot.services.support_dispatch_media import send_payload
from shop_bot.services.support_dispatch_prepare import (
    notification_markup,
    prepare,
    reply_markup,
)

logger = logging.getLogger(__name__)
RETRY_DELAYS = (5, 30, 120, 600, 1800)


def now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _connector_failure(error: BaseException) -> bool:
    cause = error.__cause__
    return isinstance(cause, ClientConnectorError)


def classify(error: Exception, attempts: int) -> tuple[str, str, datetime | None]:
    """Only a server rejection or proven pre-connect failure permits another attempt."""
    code = type(error).__name__
    if isinstance(error, TelegramRetryAfter):
        if attempts > len(RETRY_DELAYS):
            return "failed", code, None
        return "retry_wait", code, now() + timedelta(seconds=max(1, error.retry_after))
    if isinstance(error, TelegramForbiddenError | TelegramBadRequest | TelegramUnauthorizedError):
        return "failed", code, None
    if _connector_failure(error):
        if attempts > len(RETRY_DELAYS):
            return "failed", code, None
        delay = RETRY_DELAYS[attempts - 1] * (0.9 + randbelow(201) / 1000)
        return "retry_wait", code, now() + timedelta(seconds=delay)
    if isinstance(error, KeyError | ValueError | TypeError):
        return "failed", code, None
    return "unknown", code, None


async def _claim(maker: async_sessionmaker, enabled: bool) -> Delivery | None:
    async with maker() as session:
        repo = SupportDispatchRepo(session)
        await repo.recover(now())
        job = await repo.claim(now()) if enabled else None
        await session.commit()
        return job


async def _finish(
    maker: async_sessionmaker,
    job: Delivery,
    state: str,
    error: str = "",
    next_at: datetime | None = None,
    blocked: bool = False,
) -> None:
    async with maker() as session:
        repo = SupportDispatchRepo(session)
        changed = await repo.finish(job, state, error, next_at)
        if changed and blocked and job.kind == "reply":
            user = await Uow(session).users.get(job.recipient_id)
            if user is not None:
                user.blocked = True
        await session.commit()
    logger.info("Support outbox %s %s attempt %s: %s", job.id, state, job.attempts, error)


async def dispatch_once(bot: Bot, maker: async_sessionmaker, config: Settings) -> bool:
    """Claim, perform and record one API operation. True also when a job is rejected."""
    job = await _claim(maker, config.support_delivery_enabled)
    if job is None:
        return False
    prepared = await prepare(maker, config, job)
    if prepared.rejection:
        state = "failed" if prepared.rejection == "Recipient stopped the bot" else "cancelled"
        await _finish(maker, job, state, prepared.rejection)
        return True
    markup = await _markup(bot, maker, job, prepared.language)
    if markup is None:
        return True
    payload = prepared.payload
    if payload.get("role") == "label":
        with using(prepared.language):
            payload = {**payload, "text": t(payload["text"])}
    return await _deliver(bot, maker, job, payload, markup)


async def _markup(
    bot: Bot,
    maker: async_sessionmaker,
    job: Delivery,
    language: str,
) -> InlineKeyboardMarkup | None:
    if job.kind != "notify":
        return reply_markup(language)
    try:
        return await notification_markup(bot, job.thread_id)
    except TelegramAPIError:
        state = "failed" if job.attempts > len(RETRY_DELAYS) else "retry_wait"
        await _finish(maker, job, state, "Bot identity unavailable", now() + timedelta(seconds=30))
        return None


async def _deliver(bot: Bot, maker: async_sessionmaker, job: Delivery, payload, markup) -> bool:
    try:
        message_ids = await _send_ids(bot, job.recipient_id, payload, markup)
    except (TelegramAPIError, OSError, TimeoutError, KeyError, ValueError, TypeError) as error:
        state, code, next_at = classify(error, job.attempts)
        if payload.get("edit_message_id") and state == "unknown":
            state = "retry_wait" if job.attempts <= len(RETRY_DELAYS) else "failed"
            next_at = now() + timedelta(seconds=30)
        await _finish(maker, job, state, code, next_at, isinstance(error, TelegramForbiddenError))
        return True
    if not message_ids:
        await _finish(maker, job, "unknown", "Telegram returned no message identifiers")
        return True
    async with maker() as session:
        await SupportDispatchRepo(session).sent(job, bot.id, message_ids)
        await session.commit()
    return True


async def _send_ids(bot: Bot, chat_id: int, payload, markup) -> list[int]:
    edit_id = payload.get("edit_message_id")
    if edit_id is not None:
        try:
            await bot.edit_message_text(
                payload["text"],
                chat_id=chat_id,
                message_id=edit_id,
                reply_markup=markup,
                parse_mode=None,
            )
            return [edit_id]
        except TelegramBadRequest as error:
            reason = str(error).lower()
            if "not modified" in reason:
                return [edit_id]
            if not any(
                part in reason for part in ("not found", "can't be edited", "cannot be edited")
            ):
                raise
            payload.pop("edit_message_id")
    messages = await send_payload(bot, chat_id, payload, markup)
    return [message.message_id for message in messages]


async def forever(
    bot: Bot,
    maker: async_sessionmaker,
    config: Settings,
    stop: asyncio.Event,
) -> None:
    while not stop.is_set():
        try:
            worked = await dispatch_once(bot, maker, config)
        except (SQLAlchemyError, TelegramNetworkError) as error:
            logger.error(
                "Support delivery unavailable (%s); operations remain durable", type(error).__name__
            )
            worked = False
        if not worked:
            try:
                await asyncio.wait_for(stop.wait(), timeout=1)
            except TimeoutError:
                continue

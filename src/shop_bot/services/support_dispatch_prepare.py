"""Recheck delivery permissions and render notifications in short read transactions."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from aiogram import Bot
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from aiogram.utils.deep_linking import create_start_link
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.support import SupportMessage, SupportOutbox, SupportThread
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.support_dispatch import Delivery
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import BASE, t, using


@dataclass(frozen=True)
class Prepared:
    payload: dict[str, Any]
    language: str
    rejection: str = ""


async def _admin(uow: Uow, config: Settings, user_id: int | None) -> bool:
    return user_id is not None and (user_id in config.admin_ids or await uow.admins.has(user_id))


async def prepare(maker: async_sessionmaker, config: Settings, job: Delivery) -> Prepared:
    async with maker() as session:
        uow = Uow(session)
        thread = await session.get(SupportThread, job.thread_id)
        if thread is None:
            return Prepared({}, BASE, "Conversation no longer exists")
        user = await uow.users.get(thread.user_id)
        language = user.lang if user is not None and user.lang else BASE
        if job.kind == "reply":
            if not await _admin(uow, config, job.actor_id):
                return Prepared({}, language, "Sender no longer has administrator rights")
            if user is None or user.banned or thread.user_id != job.recipient_id:
                return Prepared({}, language, "Recipient is unavailable")
            if user.blocked:
                return Prepared({}, language, "Recipient stopped the bot")
            return Prepared(dict(job.payload), language)
        current = (
            job.recipient_id == config.admin_chat_id
            if config.admin_chat_id
            else await _admin(uow, config, job.recipient_id)
        )
        if not current:
            return Prepared({}, BASE, "Notification recipient no longer authorized")
        name = f"@{user.username}" if user is not None and user.username else str(thread.user_id)
        return Prepared(await _notification(uow, job, thread, name), BASE)


async def _notification(
    uow: Uow, job: Delivery, thread: SupportThread, name: str
) -> dict[str, Any]:
    rows = await uow.support.history(thread.id, limit=20)
    incoming = [row for row in rows if row.direction == "in"][:5]
    preview = "\n".join((row.text or f"[{row.kind}]")[:180] for row in reversed(incoming))
    boundary = max(thread.answered_message_id, thread.closed_message_id)
    count = await uow.session.scalar(
        select(func.count())
        .select_from(SupportMessage)
        .where(
            SupportMessage.thread_id == thread.id,
            SupportMessage.direction == "in",
            SupportMessage.id > boundary,
        )
    )
    count = max(1, count or 0) if thread.waiting_since is not None else 0
    previous = await uow.session.scalar(
        select(SupportOutbox)
        .where(
            SupportOutbox.thread_id == thread.id,
            SupportOutbox.recipient_id == job.recipient_id,
            SupportOutbox.kind == "notify",
            SupportOutbox.state == "sent",
            SupportOutbox.telegram_message_id.is_not(None),
            SupportOutbox.id < job.id,
        )
        .order_by(SupportOutbox.id.desc())
        .limit(1)
    )
    can_edit = (
        previous is not None
        and not job.payload.get("first", False)
        and thread.waiting_since is not None
        and previous.next_attempt_at >= thread.waiting_since
        and previous.created_at >= datetime.now(UTC).replace(tzinfo=None) - timedelta(hours=24)
    )
    return {
        "type": "text",
        "text": f"💬 Поддержка · диалог #{thread.id}\n{name}\nОжидают ответа: {count}\n\n{preview}",
        **({"edit_message_id": previous.telegram_message_id} if can_edit else {}),
    }


def reply_markup(language: str) -> InlineKeyboardMarkup:
    with using(language):
        return InlineKeyboardMarkup(
            inline_keyboard=[
                [
                    InlineKeyboardButton(
                        text=t("↩️ Ответить"), callback_data=SysCb(name="support_write").pack()
                    ),
                    InlineKeyboardButton(
                        text=t("📜 Переписка"), callback_data=SysCb(name="support_history").pack()
                    ),
                ]
            ]
        )


async def notification_markup(bot: Bot, thread_id: int) -> InlineKeyboardMarkup:
    link = await create_start_link(bot, f"support_{thread_id}")
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="Открыть диалог",
                    url=link,
                )
            ]
        ]
    )

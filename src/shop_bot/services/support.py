"""Persistent client support intake. Acceptance is committed before UI acknowledges it."""

from datetime import UTC, datetime, timedelta
from typing import Any

from aiogram.types import Message
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.config import Settings
from shop_bot.db.models.support import (
    SupportAttachment,
    SupportMessage,
    SupportOutbox,
    SupportTelegramRef,
    SupportThread,
)
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark
from shop_bot.services.notify import admin_targets
from shop_bot.services.support_content import content, message_content


def now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


async def _limits(uow: Uow, config: Settings, thread: SupportThread) -> None:
    for seconds, name, default in (
        (60, "support_minute_limit", 20),
        (86400, "support_day_limit", 200),
    ):
        stmt = (
            select(func.count())
            .select_from(SupportMessage)
            .where(
                SupportMessage.thread_id == thread.id,
                SupportMessage.direction == "in",
                SupportMessage.created_at >= now() - timedelta(seconds=seconds),
            )
        )
        if int(await uow.session.scalar(stmt) or 0) >= getattr(config, name, default):
            raise Notice(mark("Слишком много сообщений. Пожалуйста, попробуйте позже."))


async def _duplicate(uow: Uow, message: Message, bot_id: int) -> SupportMessage | None:
    stmt = select(SupportMessage).where(
        SupportMessage.source_bot_id == bot_id,
        SupportMessage.source_chat_id == message.chat.id,
        SupportMessage.source_message_id == message.message_id,
    )
    result = await uow.session.scalar(stmt)
    if result is not None:
        return result
    stmt = (
        select(SupportMessage)
        .join(SupportAttachment)
        .where(
            SupportMessage.source_bot_id == bot_id,
            SupportMessage.source_chat_id == message.chat.id,
            SupportAttachment.source_message_id == message.message_id,
        )
    )
    return await uow.session.scalar(stmt)


def add_attachment(uow: Uow, row: SupportMessage, value: dict[str, Any], position: int) -> None:
    if value["type"] == "text":
        return
    uow.add(
        SupportAttachment(
            message_id=row.id,
            position=position,
            kind=value["type"],
            file_id=value["file_id"],
            file_unique_id=value.get("file_unique_id", ""),
            caption=value.get("caption", ""),
            entities=value.get("caption_entities", []),
            payload=value,
            source_message_id=value.get("source_message_id"),
        )
    )


async def _notify(uow: Uow, config: Settings, thread: SupportThread, first: bool) -> None:
    for recipient in await admin_targets(uow, config):
        stmt = (
            select(SupportOutbox)
            .where(
                SupportOutbox.thread_id == thread.id,
                SupportOutbox.recipient_id == recipient,
                SupportOutbox.kind == "notify",
                SupportOutbox.state.in_(["pending", "retry_wait"]),
            )
            .order_by(SupportOutbox.id.desc())
            .limit(1)
        )
        pending = await uow.session.scalar(stmt)
        if pending is not None:
            pending.payload = {**pending.payload, "type": "notify", "thread_id": thread.id}
            continue
        uow.add(
            SupportOutbox(
                thread_id=thread.id,
                kind="notify",
                recipient_id=recipient,
                operation_key=f"notify:{thread.id}:{recipient}:{thread.last_client_message_id}:{thread.version}",
                payload={"type": "notify", "thread_id": thread.id, "first": first},
                next_attempt_at=now() + timedelta(seconds=0 if first else 5),
            )
        )


async def _album(uow: Uow, thread: SupportThread, message: Message) -> SupportMessage | None:
    if not message.media_group_id:
        return None
    return await uow.session.scalar(
        select(SupportMessage).where(
            SupportMessage.thread_id == thread.id,
            SupportMessage.direction == "in",
            SupportMessage.media_group_id == message.media_group_id,
        )
    )


async def receive(
    uow: Uow,
    config: Settings,
    message: Message,
    user_id: int,
    *,
    bot_id: int | None = None,
) -> SupportMessage:
    if not getattr(config, "support_enabled", True):
        raise Notice(mark("Поддержка временно недоступна. Попробуйте позже."))
    value = content(message)
    thread = await _client_thread(uow, message, user_id)
    identity = bot_id if bot_id is not None else message.bot.id if message.bot else 0
    duplicate = await _duplicate(uow, message, identity)
    if duplicate is not None:
        return duplicate
    row = await _album(uow, thread, message)
    first = thread.waiting_since is None
    if row is None:
        await _limits(uow, config, thread)
        row = await _new_message(uow, thread, message, value, identity)
    else:
        row.version += 1
    attachments = await uow.support.attachments(row.id)
    add_attachment(uow, row, value, len(attachments))
    uow.add(
        SupportTelegramRef(
            bot_id=identity,
            chat_id=message.chat.id,
            telegram_message_id=message.message_id,
            thread_id=thread.id,
            message_id=row.id,
            kind="incoming",
        )
    )
    _received(thread, row)
    await _notify(uow, config, thread, first)
    await uow.flush()
    return row


async def _client_thread(uow: Uow, message: Message, user_id: int) -> SupportThread:
    sender = message.from_user
    user = await uow.users.get(user_id)
    if user is not None and user.banned:
        raise Notice("Доступ закрыт.")
    if user is not None:
        user.blocked = False
    else:
        await uow.users.touch(
            user_id, sender.username if sender else None, sender.first_name if sender else "", None
        )
    value = await uow.support.thread_for_user(user_id, create=True)
    if value is None:
        raise Notice(mark("Не удалось открыть поддержку. Попробуйте позже."))
    return value


async def _new_message(
    uow: Uow,
    thread: SupportThread,
    message: Message,
    value: dict[str, Any],
    bot_id: int,
) -> SupportMessage:
    kind, text, marks = message_content(value)
    row = SupportMessage(
        thread_id=thread.id,
        direction="in",
        author_id=thread.user_id,
        kind="album" if message.media_group_id else kind,
        text=text,
        entities=marks,
        visible=True,
        source_bot_id=bot_id,
        source_chat_id=message.chat.id,
        source_message_id=message.message_id,
        media_group_id=message.media_group_id,
    )
    uow.add(row)
    await uow.flush()
    return row


def _received(thread: SupportThread, row: SupportMessage) -> None:
    if thread.waiting_since is None:
        thread.waiting_since = now()
    thread.last_client_message_id = max(thread.last_client_message_id, row.id)
    thread.closed = False
    thread.updated_at = now()
    thread.version += 1


async def accept(
    uow: Uow,
    config: Settings,
    message: Message,
    user_id: int,
    *,
    bot_id: int | None = None,
) -> SupportMessage:
    """Only return once intake and its durable notifications have actually committed."""
    try:
        row = await receive(uow, config, message, user_id, bot_id=bot_id)
        await uow.commit()
        return row
    except SQLAlchemyError as error:
        await uow.rollback()
        raise Notice(
            mark("Не удалось сохранить сообщение. Попробуйте ещё раз чуть позже.")
        ) from error

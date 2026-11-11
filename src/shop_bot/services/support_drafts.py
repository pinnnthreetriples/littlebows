"""Persisted operator previews and a single atomic confirmation for each draft."""

from datetime import datetime, timedelta
from secrets import token_urlsafe
from typing import Any

from aiogram.types import Message
from sqlalchemy import select, update

from shop_bot.config import Settings
from shop_bot.db.models.support import (
    SupportDraft,
    SupportEvent,
    SupportLease,
    SupportMessage,
    SupportOutbox,
)
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark
from shop_bot.services.support import add_attachment
from shop_bot.services.support_content import content, delivery_parts, message_content
from shop_bot.services.support_late_album import append as append_album
from shop_bot.services.support_late_album import pending_items, source_ids
from shop_bot.services.support_permissions import draft as get_draft
from shop_bot.services.support_permissions import lease, operator, thread, utcnow


async def draft(
    uow: Uow,
    config: Settings,
    thread_id: int,
    actor: int,
    token: str,
    message: Message,
) -> SupportDraft:
    await operator(uow, config, actor)
    await uow.session.execute(
        update(SupportLease)
        .where(SupportLease.thread_id == thread_id)
        .values(token=SupportLease.token)
        .execution_options(synchronize_session=False)
    )
    reservation = await lease(uow, thread_id, actor, token)
    current = await thread(uow, thread_id)
    value = content(message)
    if value.get("media_group_id"):
        value = {
            **value,
            "_first_received_at": utcnow().isoformat(),
            "_last_received_at": utcnow().isoformat(),
        }
    existing = await _existing(uow, thread_id, actor, token, value.get("media_group_id"))
    if existing is not None and existing.expires_at > utcnow():
        existing.content = _merge(existing.content, value)
        existing.updated_at = utcnow()
        existing.seen_client_message_id = current.last_client_message_id
        existing.thread_version = current.version
        result = existing
    else:
        result = SupportDraft(
            thread_id=thread_id,
            admin_id=actor,
            lease_token=token,
            content=value,
            token=token_urlsafe(24),
            seen_client_message_id=current.last_client_message_id,
            thread_version=current.version,
            expires_at=utcnow() + timedelta(hours=24),
        )
        uow.add(result)
    reservation.expires_at = utcnow() + timedelta(
        seconds=getattr(config, "support_lease_seconds", 600)
    )
    await uow.flush()
    return result


async def _existing(
    uow: Uow,
    thread_id: int,
    actor: int,
    token: str,
    group: str | None = None,
) -> SupportDraft | None:
    if group:
        matched = await uow.session.scalar(
            select(SupportDraft)
            .where(
                SupportDraft.thread_id == thread_id,
                SupportDraft.admin_id == actor,
                SupportDraft.lease_token == token,
                SupportDraft.content["media_group_id"].as_string() == group,
            )
            .order_by(SupportDraft.id.desc())
            .limit(1)
            .execution_options(populate_existing=True)
        )
        if matched is not None:
            return matched
    return await uow.session.scalar(
        select(SupportDraft)
        .where(
            SupportDraft.thread_id == thread_id,
            SupportDraft.admin_id == actor,
            SupportDraft.lease_token == token,
            SupportDraft.message_id.is_(None),
        )
        .order_by(SupportDraft.id.desc())
        .limit(1)
        .execution_options(populate_existing=True)
    )


def _merge(previous: dict[str, Any], incoming: dict[str, Any]) -> dict[str, Any]:
    group = incoming.get("media_group_id")
    if not group or previous.get("media_group_id") != group:
        return incoming
    items = previous.get("items", [previous])
    if any(item.get("source_message_id") == incoming.get("source_message_id") for item in items):
        return previous
    return {
        **previous,
        "type": "album",
        "media_group_id": group,
        "items": [*items, incoming],
        "_first_received_at": previous.get("_first_received_at", incoming["_first_received_at"]),
        "_last_received_at": incoming["_last_received_at"],
    }


async def review(
    uow: Uow,
    config: Settings,
    draft_id: int,
    actor: int,
    token: str,
) -> SupportDraft:
    await operator(uow, config, actor)
    value = await get_draft(uow, draft_id, actor)
    reservation = await lease(uow, value.thread_id, actor, token)
    current = await thread(uow, value.thread_id)
    value.seen_client_message_id = current.last_client_message_id
    value.thread_version = current.version
    value.updated_at = utcnow()
    reservation.expires_at = utcnow() + timedelta(
        seconds=getattr(config, "support_lease_seconds", 600)
    )
    return value


def _album_ready(value: dict[str, Any]) -> None:
    if not value.get("media_group_id"):
        return
    first = datetime.fromisoformat(value["_first_received_at"])
    last = datetime.fromisoformat(value["_last_received_at"])
    ready = min(first + timedelta(seconds=5), last + timedelta(seconds=1))
    if utcnow() < ready:
        raise Notice("Альбом ещё собирается. Подождите секунду и подтвердите отправку ещё раз.")


async def _fence(uow: Uow, draft_id: int) -> None:
    # Claim a SQLite write reservation before reading lease/version or confirming twice.
    await uow.session.execute(
        update(SupportDraft)
        .where(SupportDraft.id == draft_id)
        .values(token=SupportDraft.token)
        .execution_options(synchronize_session=False)
    )
    row = await uow.support.get_draft(draft_id)
    if row is not None:
        await uow.refresh(row)


async def confirm(
    uow: Uow,
    config: Settings,
    draft_id: int,
    actor: int,
    token: str,
) -> SupportMessage:
    await operator(uow, config, actor)
    await _fence(uow, draft_id)
    value = await get_draft(uow, draft_id, actor)
    if value.message_id is not None and not pending_items(value.content):
        sent = await uow.support.get_message(value.message_id)
        if sent is None:
            raise Notice("Подтверждённый ответ не найден.")
        return sent
    await lease(uow, value.thread_id, actor, token)
    _album_ready(value.content)
    if value.lease_token != token:
        raise Notice("Этот черновик принадлежит другому резерву ответа.")
    current = await thread(uow, value.thread_id)
    await uow.refresh(current)
    if (
        current.version != value.thread_version
        or current.last_client_message_id != value.seen_client_message_id
    ):
        raise Notice(
            "В диалоге есть изменения. Посмотрите последние сообщения и подтвердите ответ заново."
        )
    return await _confirmed(uow, value, actor, current.user_id)


async def _confirmed(uow: Uow, value: SupportDraft, actor: int, recipient: int) -> SupportMessage:
    if value.message_id is not None:
        return await append_album(uow, value, actor, recipient)
    row = await _outgoing(uow, value, actor)
    boundary = await uow.support.get_message(value.seen_client_message_id)
    await _enqueue(
        uow,
        recipient,
        row,
        value.content,
        boundary.version if boundary else 0,
        value.thread_version,
    )
    value.message_id = row.id
    value.content = {**value.content, "_confirmed_source_ids": source_ids(value.content)}
    uow.add(
        SupportEvent(
            thread_id=value.thread_id,
            actor_id=actor,
            event="confirm",
            payload={"message_id": row.id},
        )
    )
    await uow.flush()
    return row


async def _outgoing(uow: Uow, value: SupportDraft, actor: int) -> SupportMessage:
    kind, text, marks = message_content(value.content)
    row = SupportMessage(
        thread_id=value.thread_id,
        direction="out",
        author_id=actor,
        kind=kind,
        text=text,
        entities=marks,
        visible=False,
        reply_to_client_message_id=value.seen_client_message_id,
    )
    uow.add(row)
    await uow.flush()
    items = value.content.get("items", [value.content])
    for position, item in enumerate(items):
        add_attachment(uow, row, item, position)
    return row


async def _enqueue(
    uow: Uow,
    recipient: int,
    row: SupportMessage,
    value: dict[str, Any],
    seen_client_version: int,
    thread_version: int,
) -> None:
    parts = [
        {"type": "text", "text": mark("💬 Поддержка"), "role": "label"},
        *delivery_parts(value),
    ]
    for index, part in enumerate(parts):
        part = {
            **part,
            "seen_client_version": seen_client_version,
            "thread_version": thread_version,
            "_source_ids": source_ids(value),
        }
        uow.add(
            SupportOutbox(
                thread_id=row.thread_id,
                message_id=row.id,
                kind="reply",
                recipient_id=recipient,
                actor_id=row.author_id,
                operation_key=f"reply:{row.id}:{index}",
                payload=part,
                next_attempt_at=utcnow(),
            )
        )

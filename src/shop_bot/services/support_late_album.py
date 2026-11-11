"""Explicitly confirmed late album elements extend one logical answer without resends."""

from typing import Any

from shop_bot.db.models.support import SupportDraft, SupportEvent, SupportMessage, SupportOutbox
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.support import add_attachment
from shop_bot.services.support_content import delivery_parts
from shop_bot.services.support_permissions import utcnow


def source_ids(value: dict[str, Any]) -> list[int]:
    return [
        item["source_message_id"]
        for item in value.get("items", [value])
        if item.get("source_message_id") is not None
    ]


def pending_items(value: dict[str, Any]) -> list[dict[str, Any]]:
    confirmed = value.get("_confirmed_source_ids", [])
    return [
        item
        for item in value.get("items", [value])
        if item.get("source_message_id") is not None and item["source_message_id"] not in confirmed
    ]


async def append(
    uow: Uow,
    draft: SupportDraft,
    actor: int,
    recipient: int,
) -> SupportMessage:
    row = await uow.support.get_message(draft.message_id or 0)
    if row is None:
        raise Notice("Подтверждённый ответ не найден.")
    items = pending_items(draft.content)
    attachments = await uow.support.attachments(row.id)
    for position, item in enumerate(items, start=len(attachments)):
        add_attachment(uow, row, item, position)
    row.kind = "album"
    row.version += 1
    row.reply_to_client_message_id = draft.seen_client_message_id
    boundary = await uow.support.get_message(draft.seen_client_message_id)
    await _enqueue(uow, row, draft, items, recipient, boundary.version if boundary else 0)
    draft.content = {**draft.content, "_confirmed_source_ids": source_ids(draft.content)}
    uow.add(
        SupportEvent(
            thread_id=row.thread_id,
            actor_id=actor,
            event="append_album",
            payload={"message_id": row.id, "source_ids": source_ids({"items": items})},
        )
    )
    await uow.flush()
    return row


async def _enqueue(
    uow: Uow,
    row: SupportMessage,
    draft: SupportDraft,
    items: list[dict[str, Any]],
    recipient: int,
    boundary_version: int,
) -> None:
    value = items[0] if len(items) == 1 else {"type": "album", "items": items}
    ids = source_ids(value)
    for index, part in enumerate(delivery_parts(value)):
        payload = {
            **part,
            "seen_client_version": boundary_version,
            "thread_version": draft.thread_version,
            "_source_ids": ids,
        }
        uow.add(
            SupportOutbox(
                thread_id=row.thread_id,
                message_id=row.id,
                kind="reply",
                recipient_id=recipient,
                actor_id=row.author_id,
                payload=payload,
                operation_key=f"reply:{row.id}:late:{','.join(str(i) for i in ids)}:{index}",
                next_attempt_at=utcnow(),
            )
        )

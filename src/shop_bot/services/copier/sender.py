from __future__ import annotations

import asyncio
import contextlib
import copy
import logging
import os
import random
from collections.abc import Awaitable, Callable, Sequence
from datetime import UTC, datetime
from typing import Any

from telethon import TelegramClient, types
from telethon.errors import (
    ChatAdminRequiredError,
    FileReferenceExpiredError,
    FloodWaitError,
    RPCError,
)

from shop_bot.services.copier.config import FloodSafetyAbortError
from shop_bot.services.copier.media import (
    filter_entities,
    is_too_large,
    sanitize_attributes,
)
from shop_bot.services.copier.reuse import send_album_by_reference

logger = logging.getLogger(__name__)


async def download_media_file(
    reader: TelegramClient,
    source_entity: Any,
    message: Any,
    tmpdir: str,
    cancel_event: asyncio.Event,
    handle_flood: Callable[[FloodWaitError], Awaitable[None]],
) -> str | None:
    current: Any = message
    for _ in range(4):
        if cancel_event.is_set():
            raise asyncio.CancelledError()
        try:
            return await current.download_media(file=tmpdir)
        except FileReferenceExpiredError:
            fresh: Any = await reader.get_messages(source_entity, ids=message.id)
            if not fresh:
                return None
            current = fresh
        except FloodWaitError as exc:
            await handle_flood(exc)
    return None


async def send_media_message(
    writer: TelegramClient,
    target_entity: Any,
    path: str,
    message: Any,
    kind: str,
    caption: str | None,
    entities: list[Any],
    buttons: list[list[Any]] | None,
    send_entities_fn: Callable[..., Awaitable[Any]],
) -> Any:
    document = getattr(message, "document", None)
    if kind == "photo":
        return await send_entities_fn(
            lambda ents: writer.send_file(
                target_entity,
                path,
                caption=caption,  # ty: ignore[invalid-argument-type]  None means no caption
                formatting_entities=ents,
                buttons=buttons,
            ),
            entities,
        )
    attributes = sanitize_attributes(document) if document else None
    mime_type = getattr(document, "mime_type", None)
    force_document = kind == "document" or (kind == "sticker" and (mime_type or "") == "image/webp")
    streaming = any(
        isinstance(attr, types.DocumentAttributeVideo)
        and getattr(attr, "supports_streaming", False)
        for attr in (getattr(document, "attributes", None) or [])
    )
    return await send_entities_fn(
        lambda ents: writer.send_file(
            target_entity,
            path,
            caption=caption,  # ty: ignore[invalid-argument-type]  None means no caption
            formatting_entities=ents,
            buttons=buttons,
            # Telethon defaults both to None but leaves None out of their annotations.
            attributes=attributes,  # ty: ignore[invalid-argument-type]
            mime_type=mime_type,  # ty: ignore[invalid-argument-type]
            force_document=force_document,
            voice_note=kind == "voice",
            video_note=kind == "video_note",
            supports_streaming=streaming,
            nosound_video=kind == "gif",
        ),
        entities,
    )


async def send_cloned_poll(
    writer: TelegramClient,
    target_entity: Any,
    message: Any,
    send_entities_fn: Callable[..., Awaitable[Any]],
) -> Any:
    # Telethon's message.poll is the MessageMediaPoll wrapper; the Poll itself sits inside it.
    poll = getattr(message.media, "poll", None)
    if poll is None or getattr(poll, "quiz", False):
        raise ValueError("Опросы-викторины не могут быть пересозданы")
    close_date = getattr(poll, "close_date", None)
    if close_date and close_date <= datetime.now(UTC):
        close_date = None
    clone = copy.copy(poll)
    clone.id = 0
    if hasattr(clone, "hash"):
        clone.hash = 0
    clone.closed = False
    clone.quiz = False
    clone.close_date = close_date
    if hasattr(clone, "creator"):
        clone.creator = None
    if close_date:
        clone.close_period = None
    media = types.InputMediaPoll(poll=clone)
    return await send_entities_fn(lambda _ents: writer.send_file(target_entity, media), [])


async def prepare_album_payload(
    copier: Any,
    messages: Sequence[Any],
) -> tuple[list[str], list[str], list[list[Any]], list[Any], list[tuple[str, list[Any]]]]:
    paths: list[str] = []
    captions: list[str] = []
    entities: list[list[Any]] = []
    kept: list[Any] = []
    tails: list[tuple[str, list[Any]]] = []
    for message in messages:
        if copier.cancel_event.is_set():
            raise asyncio.CancelledError()
        if is_too_large(message, copier.cfg.max_file_mb):
            copier.skipped += 1
            continue
        path = await copier._download(message)
        if not path:
            copier.failed += 1
            logger.error("Album item %d was not downloaded, skipping it", message.id)
            continue
        caption, ents, tail = copier._plan_caption(message.message or "", filter_entities(message))
        paths.append(path)
        captions.append(caption or "")
        entities.append(ents)
        kept.append(message)
        if tail:
            tails.append(tail)
    return paths, captions, entities, kept, tails


async def send_album_tails(copier: Any, tails: Sequence[tuple[str, list[Any]]]) -> None:
    for text, ents in tails:
        try:
            await copier._send_text(text, ents, None, False)
        except (RPCError, OSError, ValueError, RuntimeError) as exc:
            copier.failed += 1
            logger.error("Album caption tail failed: %s", exc)


async def send_album_items(copier: Any, kept: Sequence[Any], paths: Sequence[str]) -> None:
    # Only the kept items: skipped and failed ones are already counted. Progress is saved per
    # item so a restart in the middle does not post the same items again. The files were already
    # downloaded for the group send, so each item reuses its path instead of downloading again.
    for index, (message, path) in enumerate(zip(kept, paths, strict=True)):
        if index:
            pause = random.uniform(copier.cfg.pace.delay_min, copier.cfg.pace.delay_max)  # noqa: S311
            await copier._pause(pause * copier.delay_multiplier)
        await copier._send_one(message, path)
        await copier._mark_done([message])


async def send_album_group(
    copier: Any,
    messages: Sequence[Any],
) -> None:
    if await send_album_by_reference(copier, messages):
        return
    paths, captions, entities, kept, tails = await prepare_album_payload(copier, messages)
    if not paths:
        return
    if len(paths) == 1:
        for path in paths:
            with contextlib.suppress(OSError):
                os.remove(path)
        await copier._send_one(kept[0])
        return
    sent = False
    try:
        await copier._send_entities(
            lambda ents: copier.writer.send_file(
                copier.target_entity,
                paths,
                caption=captions,
                formatting_entities=ents,
                force_document=False,
                supports_streaming=True,
            ),
            entities,
        )
        sent = True
        copier.copied += len(paths)
        copier.by_kind["album"] += len(paths)
    except FloodSafetyAbortError:
        raise
    except (RPCError, OSError, ValueError, RuntimeError) as exc:
        logger.error("Album copy failed (%s), retrying item by item", exc)
        await send_album_items(copier, kept, paths)
    finally:
        for path in paths:
            with contextlib.suppress(OSError):
                os.remove(path)
    if sent:
        await send_album_tails(copier, tails)


def check_delete_rights_error(exc: Exception) -> None:
    msg = str(exc).upper()
    if isinstance(exc, ChatAdminRequiredError) or any(
        k in msg for k in ("ADMIN", "RIGHT", "FORBIDDEN")
    ):
        raise RuntimeError(
            "У бота или аккаунта нет прав администратора на 'Удаление сообщений' в целевом канале."
        ) from exc


async def delete_messages_batch(
    writer: TelegramClient,
    target_entity: Any,
    ids: list[int],
    cancel_event: asyncio.Event,
    handle_flood: Callable[[FloodWaitError], Awaitable[None]],
) -> int:
    if not ids:
        return 0
    while True:
        if cancel_event.is_set():
            raise asyncio.CancelledError()
        try:
            await writer.delete_messages(target_entity, ids, revoke=True)
            return len(ids)
        except FloodWaitError as exc:
            await handle_flood(exc)
        except (ChatAdminRequiredError, RPCError) as exc:
            check_delete_rights_error(exc)
            raise

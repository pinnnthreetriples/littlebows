from __future__ import annotations

import logging
from collections.abc import Sequence
from typing import Any

from telethon.errors import PeerFloodError, RPCError

from shop_bot.services.copier.media import filter_entities

logger = logging.getLogger(__name__)


def can_reuse_media(copier: Any, message: Any) -> bool:
    # Only the account that reads can reuse its own file references; a bot cannot. Protected
    # sources forbid forwarding, so their media has to go through download and upload.
    if copier.writer is not copier.reader:
        return False
    return not getattr(copier.source_entity, "noforwards", False) and not getattr(
        message, "noforwards", False
    )


async def send_by_reference(
    copier: Any, message: Any, entities: list[Any], buttons: list[list[Any]] | None
) -> bool:
    """Send the message media without downloading it; False means "use the download path"."""
    if not can_reuse_media(copier, message):
        return False
    # Nothing is downloaded, so the max_file_mb limit does not apply to this path.
    caption, ents, tail = copier._plan_caption(message.message or "", entities)
    try:
        await copier._send_entities(
            lambda e: copier.writer.send_file(
                copier.target_entity,
                message.media,
                caption=caption,
                formatting_entities=e,
                buttons=buttons,
            ),
            ents,
        )
    except PeerFloodError:
        raise
    except RPCError as exc:
        logger.warning("Direct send of message %d failed (%s), downloading it", message.id, exc)
        return False
    if tail:
        await copier._send_text(*tail, None, False)
    return True


async def send_album_by_reference(copier: Any, messages: Sequence[Any]) -> bool:
    if not all(can_reuse_media(copier, m) for m in messages):
        return False
    captions: list[str] = []
    entities: list[list[Any]] = []
    tails: list[tuple[str, list[Any]]] = []
    for message in messages:
        caption, ents, tail = copier._plan_caption(message.message or "", filter_entities(message))
        captions.append(caption or "")
        entities.append(ents)
        if tail:
            tails.append(tail)
    try:
        await copier._send_entities(
            lambda e: copier.writer.send_file(
                copier.target_entity,
                [m.media for m in messages],
                caption=captions,
                formatting_entities=e,
            ),
            entities,
        )
    except PeerFloodError:
        raise
    except RPCError as exc:
        logger.warning("Direct album send failed (%s), downloading the files", exc)
        return False
    copier.copied += len(messages)
    copier.by_kind["album"] += len(messages)
    for text, ents in tails:
        await copier._send_text(text, ents, None, False)
    return True

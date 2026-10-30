from __future__ import annotations

import contextlib
import logging
import os
from typing import TYPE_CHECKING, Any

from telethon.errors import FloodWaitError, PeerFloodError, RPCError

from shop_bot.services.copier.config import (
    MEDIA_KINDS,
    PLAIN_MEDIA_KINDS,
    FloodSafetyAbortError,
)
from shop_bot.services.copier.emitter import EmitMixin
from shop_bot.services.copier.media import (
    build_buttons,
    filter_entities,
    has_web_preview,
    is_too_large,
    message_kind,
)
from shop_bot.services.copier.reuse import send_by_reference
from shop_bot.services.copier.sender import send_cloned_poll, send_media_message

logger = logging.getLogger(__name__)


class SendMixin(EmitMixin):
    """Per-message dispatch: one source message in, one send out (text, poll, media)."""

    skipped: int
    failed: int
    copied: int
    by_kind: dict[str, int]
    if TYPE_CHECKING:

        async def _download(self, message: Any) -> str | None: ...

    async def _send_media(
        self,
        message: Any,
        kind: str,
        entities: list[Any],
        buttons: list[list[Any]] | None,
        path: str | None = None,
    ) -> None:
        # A path means the file is already downloaded (album fallback): do not fetch it again.
        path = path or await self._download(message)
        if not path:
            raise RuntimeError("Ошибка скачивания медиафайла")
        caption, ents, tail = self._plan_caption(message.message or "", entities)
        try:
            await send_media_message(
                self.writer,
                self.target_entity,
                path,
                message,
                kind,
                caption,
                ents,
                buttons,
                self._send_entities,
            )
        finally:
            with contextlib.suppress(OSError):
                os.remove(path)
        if tail:
            await self._send_text(*tail, None, False)

    async def _dispatch_send(
        self, message: Any, kind: str, entities: list[Any], path: str | None = None
    ) -> str:
        text = message.message or ""
        buttons = build_buttons(message) if self.is_bot else None
        if kind == "text":
            if not text:
                self.skipped += 1
                return "skipped"
            await self._send_text(text, entities, buttons, has_web_preview(message))
        elif kind == "poll":
            await send_cloned_poll(self.writer, self.target_entity, message, self._send_entities)
        elif kind in PLAIN_MEDIA_KINDS:
            caption, ents, tail = self._plan_caption(text, entities)
            await self._send_entities(
                lambda e: self.writer.send_file(
                    self.target_entity,
                    message.media,
                    caption=caption,  # ty: ignore[invalid-argument-type]  None means no caption
                    formatting_entities=e,
                    buttons=buttons,
                ),
                ents,
            )
            if tail:
                await self._send_text(*tail, None, False)
        elif kind in MEDIA_KINDS:
            if await send_by_reference(self, message, entities, buttons):
                pass
            elif is_too_large(message, self.cfg.max_file_mb):
                self.skipped += 1
                if not text:
                    return "skipped"
                await self._send_text(text, entities, buttons, False)
            else:
                await self._send_media(message, kind, entities, buttons, path)
        else:
            self.skipped += 1
            return "unsupported"
        self.copied += 1
        self.by_kind[kind] += 1
        return "ok"

    async def _send_one(self, message: Any, path: str | None = None) -> str:
        kind = message_kind(message)
        while True:
            try:
                with self._track_emoji():
                    return await self._dispatch_send(message, kind, filter_entities(message), path)
            except PeerFloodError as exc:
                raise FloodSafetyAbortError(
                    "Telegram ограничил аккаунт за флуд (PeerFloodError). "
                    "Копирование остановлено для защиты аккаунта от бана."
                ) from exc
            except FloodSafetyAbortError:
                raise
            except FloodWaitError as exc:
                await self._handle_flood(exc)
            except (RPCError, OSError, ValueError, RuntimeError) as exc:
                self.failed += 1
                logger.error("Failed to copy message %d: %s", message.id, exc)
                return "failed"

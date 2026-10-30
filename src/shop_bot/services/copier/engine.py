from __future__ import annotations

import asyncio
import contextlib
import logging
import os
import random
import shutil
import tempfile
from collections import defaultdict
from collections.abc import Awaitable, Callable
from typing import Any

from telethon import TelegramClient
from telethon.errors import (
    FloodWaitError,
    PeerFloodError,
    RPCError,
)

from shop_bot.services.copier.clearing import ClearMixin
from shop_bot.services.copier.config import (
    ALBUM_KINDS,
    MEDIA_KINDS,
    PLAIN_MEDIA_KINDS,
    CopierConfig,
    FloodSafetyAbortError,
)
from shop_bot.services.copier.emitter import EmitMixin
from shop_bot.services.copier.media import (
    build_buttons,
    filter_entities,
    has_web_preview,
    is_allowed,
    is_noise,
    is_too_large,
    message_kind,
)
from shop_bot.services.copier.peer import invite_hash, join_by_invite
from shop_bot.services.copier.sender import (
    download_media_file,
    send_album_group,
    send_cloned_poll,
    send_media_message,
)

logger = logging.getLogger(__name__)


class ChannelCopier(EmitMixin, ClearMixin):
    def __init__(
        self,
        reader_client: TelegramClient,
        writer_client: TelegramClient,
        cfg: CopierConfig,
        cancel_event: asyncio.Event | None = None,
        progress_cb: Callable[[int, int, int, int], Awaitable[None]] | None = None,
        boundary_cb: Callable[[int], Awaitable[None]] | None = None,
    ) -> None:
        self.reader, self.writer, self.cfg = reader_client, writer_client, cfg
        self.cancel_event = cancel_event or asyncio.Event()
        self.progress_cb = progress_cb
        self.boundary_cb = boundary_cb
        self.premium = False
        self.is_bot = False
        self.emoji_free: dict[int, bool] = {}
        self.by_kind: dict[str, int] = defaultdict(int)
        self.copied = self.failed = self.skipped = self.seen = self.batch_count = (
            self.consecutive_floods
        ) = 0
        self.emoji_stripped = self.last_source_id = 0
        self.delay_multiplier = 1.0
        self.tmpdir = ""
        self.source_entity: Any = None
        self.target_entity: Any = None
        self._emoji_lost = False
        self._dialogs_loaded: set[int] = set()

    async def _load_dialogs(self, client: TelegramClient) -> None:
        if id(client) not in self._dialogs_loaded:
            self._dialogs_loaded.add(id(client))
            await client.get_dialogs()

    async def _resolve_entities(self) -> None:
        for role, client, peer in (
            ("источник", self.reader, self.cfg.source),
            ("целевой канал", self.writer, self.cfg.target),
        ):
            if link_hash := invite_hash(peer):
                entity = await join_by_invite(client, link_hash)
            else:
                try:
                    entity = await client.get_entity(peer)
                except Exception as exc:
                    try:
                        await self._load_dialogs(client)
                        entity = await client.get_entity(peer)
                    except Exception:
                        raise ValueError(
                            f"Не удалось открыть {role} {peer}: проверьте доступ."
                        ) from exc
            if role == "источник":
                self.source_entity = entity
            else:
                self.target_entity = entity

    async def _handle_flood(self, exc: FloodWaitError) -> None:
        self.consecutive_floods += 1
        if exc.seconds > self.cfg.max_flood_wait:
            raise FloodSafetyAbortError(
                f"Превышен лимит ожидания Telegram ({exc.seconds}с > {self.cfg.max_flood_wait}с). "
                "Остановка задачи для защиты аккаунта от спам-блока."
            )
        if self.consecutive_floods >= self.cfg.max_consecutive_floods:
            raise FloodSafetyAbortError(
                f"Telegram ограничил отправку сообщений {self.consecutive_floods} раз подряд. "
                "Остановка для защиты аккаунта от блокировки."
            )
        self.delay_multiplier = min(self.delay_multiplier * 1.3, 3.0)
        wait = exc.seconds + random.uniform(2.0, 5.0)  # noqa: S311
        logger.warning("FloodWait: sleeping %.1fs (flood #%d)", wait, self.consecutive_floods)
        await asyncio.sleep(wait)

    async def _download(self, message: Any) -> str | None:
        return await download_media_file(
            self.reader,
            self.source_entity,
            message,
            self.tmpdir,
            self.cancel_event,
            self._handle_flood,
        )

    async def _send_media(
        self, message: Any, kind: str, entities: list[Any], buttons: list[list[Any]] | None
    ) -> None:
        path = await self._download(message)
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

    async def _dispatch_send(self, message: Any, kind: str, entities: list[Any]) -> str:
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
                    caption=caption,
                    formatting_entities=e,
                    buttons=buttons,
                ),
                ents,
            )
            if tail:
                await self._send_text(*tail, None, False)
        elif kind in MEDIA_KINDS:
            if is_too_large(message, self.cfg.max_file_mb):
                self.skipped += 1
                if not text:
                    return "skipped"
                await self._send_text(text, entities, buttons, False)
            else:
                await self._send_media(message, kind, entities, buttons)
        else:
            self.skipped += 1
            return "unsupported"
        self.copied += 1
        self.by_kind[kind] += 1
        return "ok"

    async def _send_one(self, message: Any) -> str:
        kind = message_kind(message)
        while True:
            try:
                with self._track_emoji():
                    return await self._dispatch_send(message, kind, filter_entities(message))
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

    async def _flush(self, batch: list[Any]) -> None:
        if self.cancel_event.is_set():
            raise asyncio.CancelledError()
        keep = [m for m in batch if is_allowed(message_kind(m), self.cfg.media)]
        if dropped := len(batch) - len(keep):
            self.skipped += dropped
        album = (
            len(keep) > 1
            and keep[0].grouped_id is not None
            and all(m.grouped_id == keep[0].grouped_id for m in keep)
            and all(message_kind(m) in ALBUM_KINDS for m in keep)
        )
        # Progress is saved right after each send and before the pacing sleep: a restart during
        # the sleep must not make the resumed job post the same message again.
        if album:
            with self._track_emoji():
                await send_album_group(self, keep)
            await self._mark_done(batch)
            await self._apply_pacing(kind="album")
            return
        for message in keep:
            await self._send_one(message)
            await self._mark_done([message])
            await self._apply_pacing(kind=message_kind(message))
        await self._mark_done(batch)

    async def _mark_done(self, messages: list[Any]) -> None:
        last = max([self.last_source_id, *(m.id for m in messages)])
        if last != self.last_source_id and self.progress_cb:
            await self.progress_cb(self.copied, self.failed, self.skipped, last)
        self.last_source_id = last

    async def _process_stream_item(self, message: Any, pending: list[Any]) -> list[Any]:
        if is_noise(message):
            self.skipped += 1
            if pending:
                await self._flush(pending)
            return [] if pending else pending
        if (
            pending
            and (message.grouped_id is None or pending[0].grouped_id != message.grouped_id)
            or len(pending) >= 10
        ):
            await self._flush(pending)
            pending = []
        pending.append(message)
        return pending

    async def _first_min_id(self) -> int | None:
        floor = self.cfg.resume_after_id or 0
        if self.cfg.limit is None:
            return floor
        posts, last_group, start = 0, None, None
        async for message in self.reader.iter_messages(
            self.source_entity, **({"min_id": floor} if floor else {})
        ):
            if self.cancel_event.is_set():
                raise asyncio.CancelledError()
            if is_noise(message):
                continue
            if message.grouped_id is None or message.grouped_id != last_group:
                if posts >= self.cfg.limit:
                    break
                posts += 1
            last_group = message.grouped_id
            start = message.id
        return None if start is None else start - 1

    async def run(self) -> dict[str, Any]:
        self.tmpdir = tempfile.mkdtemp(prefix="tg_shopbot_copy_")
        try:
            await self._resolve_entities()
            with contextlib.suppress(Exception):
                me = await self.writer.get_me()
                self.premium = getattr(me, "premium", False) is True
                self.is_bot = getattr(me, "bot", False) is True

            clearing = self.cfg.clear_target or self.cfg.clear_mode in ("all", "selective")
            boundary = await self._compute_boundary() if clearing else None

            min_id = await self._first_min_id()
            if min_id is not None:
                pending: list[Any] = []
                stream = self.reader.iter_messages(
                    self.source_entity, reverse=True, **({"min_id": min_id} if min_id else {})
                )
                async for message in stream:
                    if self.cancel_event.is_set():
                        raise asyncio.CancelledError()
                    self.seen += 1
                    if self.seen % 30 == 0:
                        read_pause = random.uniform(0.5, 1.2)  # noqa: S311
                        await asyncio.sleep(read_pause)
                    pending = await self._process_stream_item(message, pending)
                if pending:
                    await self._flush(pending)

            cleared = 0
            if clearing and not (self.copied == 0 and self.failed > 0):
                cleared = await self.clear_target(boundary)

            return {
                "copied": self.copied,
                "failed": self.failed,
                "skipped": self.skipped,
                "seen": self.seen,
                "cleared": cleared,
                "by_kind": dict(self.by_kind),
                "emoji_stripped": self.emoji_stripped,
                "last_source_id": self.last_source_id,
                "delete_before_id": boundary,
            }
        finally:
            shutil.rmtree(self.tmpdir, ignore_errors=True)

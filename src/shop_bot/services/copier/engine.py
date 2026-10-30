from __future__ import annotations

import asyncio
import contextlib
import logging
import random
import shutil
import tempfile
from collections import defaultdict
from collections.abc import Awaitable, Callable
from typing import Any

from telethon import TelegramClient
from telethon.errors import FloodWaitError

from shop_bot.services.copier.clearing import ClearMixin
from shop_bot.services.copier.config import (
    ALBUM_KINDS,
    CopierConfig,
    FloodSafetyAbortError,
)
from shop_bot.services.copier.dispatch import SendMixin
from shop_bot.services.copier.media import (
    is_allowed,
    is_noise,
    message_kind,
)
from shop_bot.services.copier.resolve import ResolveMixin
from shop_bot.services.copier.sender import (
    download_media_file,
    send_album_group,
)

logger = logging.getLogger(__name__)


class ChannelCopier(SendMixin, ClearMixin, ResolveMixin):
    def __init__(
        self,
        reader_client: TelegramClient,
        writer_client: TelegramClient,
        cfg: CopierConfig,
        cancel_event: asyncio.Event | None = None,
        progress_cb: Callable[[int, int, int, int], Awaitable[None]] | None = None,
        boundary_cb: Callable[[int], Awaitable[None]] | None = None,
        total_cb: Callable[[int], Awaitable[None]] | None = None,
    ) -> None:
        self.reader, self.writer, self.cfg = reader_client, writer_client, cfg
        self.cancel_event = cancel_event or asyncio.Event()
        self.progress_cb = progress_cb
        self.boundary_cb = boundary_cb
        self.total_cb = total_cb
        self.premium = False
        self.is_bot = False
        self.emoji_free: dict[int, bool] = {}
        self.by_kind: dict[str, int] = defaultdict(int)
        self.copied = self.failed = self.skipped = self.seen = self.batch_count = (
            self.consecutive_floods
        ) = 0
        self.emoji_stripped = self.last_source_id = self.posts = 0
        self.total_posts: int | None = None  # posts this run will copy, see _first_min_id
        self.delay_multiplier = 1.0
        self.tmpdir = ""
        self.source_entity: Any = None
        self.target_entity: Any = None
        self._emoji_lost = False
        self._dialogs_loaded: set[int] = set()

    async def _handle_flood(self, exc: FloodWaitError) -> None:
        self.consecutive_floods += 1
        if exc.seconds > self.cfg.pace.max_flood_wait:
            raise FloodSafetyAbortError(
                f"Превышен лимит ожидания Telegram ({exc.seconds}с > {self.cfg.pace.max_flood_wait}с). "
                "Остановка задачи для защиты аккаунта от спам-блока."
            )
        if self.consecutive_floods >= self.cfg.pace.max_consecutive_floods:
            raise FloodSafetyAbortError(
                f"Telegram ограничил отправку сообщений {self.consecutive_floods} раз подряд. "
                "Остановка для защиты аккаунта от блокировки."
            )
        self.delay_multiplier = min(self.delay_multiplier * 1.3, 3.0)
        wait = exc.seconds + random.uniform(2.0, 5.0)  # noqa: S311
        logger.warning("FloodWait: sleeping %.1fs (flood #%d)", wait, self.consecutive_floods)
        await self._pause(wait)

    async def _download(self, message: Any) -> str | None:
        return await download_media_file(
            self.reader,
            self.source_entity,
            message,
            self.tmpdir,
            self.cancel_event,
            self._handle_flood,
        )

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
            self.posts += 1
            await self._mark_done(batch)
            await self._apply_pacing(kind="album")
            return
        if not keep:
            self.posts += 1  # a batch is one post even when the media filter dropped all of it
        for message in keep:
            await self._send_one(message)
            if message is keep[-1]:
                self.posts += 1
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
            if self.total_cb and self.total_posts is not None:
                await self.total_cb(self.total_posts)
            if min_id is not None:
                pending: list[Any] = []
                stream = self.reader.iter_messages(self.source_entity, reverse=True, min_id=min_id)
                async for message in stream:
                    if self.cancel_event.is_set():
                        raise asyncio.CancelledError()
                    self.seen += 1
                    if self.seen % 30 == 0:
                        read_pause = random.uniform(0.5, 1.2)  # noqa: S311
                        await self._pause(read_pause)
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

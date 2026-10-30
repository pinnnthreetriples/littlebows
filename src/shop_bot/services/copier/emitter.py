from __future__ import annotations

import asyncio
import contextlib
import logging
import random
from collections.abc import Awaitable, Callable, Generator
from typing import TYPE_CHECKING, Any

from telethon import TelegramClient
from telethon.errors import FloodWaitError, PremiumAccountRequiredError, RPCError

from shop_bot.services.copier.config import MEDIA_KINDS, CopierConfig
from shop_bot.services.copier.media import (
    custom_emoji_ids,
    has_custom_emoji,
    is_emoji_error,
    load_emoji_flags,
    split_text,
    strip_custom_emoji,
    utf16_len,
)

logger = logging.getLogger(__name__)

TEXT_LIMIT = 4096
CAPTION_LIMIT = 1024
PREMIUM_CAPTION_LIMIT = 4096
DELAY_DECAY = 0.95


async def sleep_unless_cancelled(cancel_event: asyncio.Event, delay: float) -> None:
    """Sleep for ``delay`` seconds, but wake up and raise CancelledError once the job is stopped."""
    if cancel_event.is_set():
        raise asyncio.CancelledError()
    sleeper = asyncio.ensure_future(asyncio.sleep(delay))
    waiter = asyncio.ensure_future(cancel_event.wait())
    try:
        await asyncio.wait({sleeper, waiter}, return_when=asyncio.FIRST_COMPLETED)
    finally:
        sleeper.cancel()
        waiter.cancel()
    if cancel_event.is_set():
        raise asyncio.CancelledError()


class EmitMixin:
    reader: TelegramClient
    writer: TelegramClient
    target_entity: Any
    cancel_event: asyncio.Event
    emoji_free: dict[int, bool]
    emoji_stripped: int
    consecutive_floods: int
    premium: bool
    is_bot: bool
    _emoji_lost: bool
    cfg: CopierConfig
    batch_count: int
    delay_multiplier: float
    if TYPE_CHECKING:

        async def _handle_flood(self, exc: FloodWaitError) -> None: ...

    async def _pause(self, delay: float) -> None:
        await sleep_unless_cancelled(self.cancel_event, delay)

    @property
    def caption_limit(self) -> int:
        return PREMIUM_CAPTION_LIMIT if self.premium and not self.is_bot else CAPTION_LIMIT

    @contextlib.contextmanager
    def _track_emoji(self) -> Generator[None]:
        outer, self._emoji_lost = self._emoji_lost, False
        try:
            yield
        finally:
            if self._emoji_lost:
                self.emoji_stripped += 1
            self._emoji_lost = outer

    async def _send_entities(
        self, call: Callable[[list[Any]], Awaitable[Any]], entities: list[Any]
    ) -> Any:
        current, stage = entities, 0
        while True:
            if self.cancel_event.is_set():
                raise asyncio.CancelledError()
            try:
                result = await call(current)
                self.consecutive_floods = 0
                # Successful sends win back the pace that FloodWaits slowed down.
                self.delay_multiplier = max(1.0, self.delay_multiplier * DELAY_DECAY)
                return result
            except FloodWaitError as exc:
                await self._handle_flood(exc)
            except RPCError as exc:
                if not (
                    isinstance(exc, PremiumAccountRequiredError) or is_emoji_error(exc)
                ) or not has_custom_emoji(current):
                    raise
                self._emoji_lost = True
                if stage == 0:
                    stage = 1
                    with contextlib.suppress(Exception):
                        await load_emoji_flags(
                            self.reader, custom_emoji_ids(current), self.emoji_free
                        )
                    partial = strip_custom_emoji(current, self.emoji_free)
                    if len(custom_emoji_ids(partial)) < len(custom_emoji_ids(current)):
                        current = partial
                        continue
                current = strip_custom_emoji(current)

    def _plan_caption(
        self, text: str, entities: list[Any]
    ) -> tuple[str | None, list[Any], tuple[str, list[Any]] | None]:
        if utf16_len(text) <= self.caption_limit:
            return text or None, entities, None
        return None, [], (text, entities)

    async def _send_text(
        self, text: str, entities: list[Any], buttons: list[list[Any]] | None, preview: bool
    ) -> None:
        chunks = split_text(text, entities, TEXT_LIMIT)
        for index, (chunk, ents) in enumerate(chunks):
            await self._send_entities(
                lambda e, c=chunk, i=index: self.writer.send_message(
                    self.target_entity,
                    c,
                    formatting_entities=e,
                    link_preview=preview and i == 0,
                    buttons=buttons if i == len(chunks) - 1 else None,
                ),
                ents,
            )

    async def _apply_pacing(self, kind: str = "text", is_album: bool = False) -> None:
        self.batch_count += 1
        album_mode = is_album or kind == "album"
        min_d = self.cfg.pace.album_delay_min if album_mode else self.cfg.pace.delay_min
        max_d = self.cfg.pace.album_delay_max if album_mode else self.cfg.pace.delay_max
        if kind in MEDIA_KINDS and not album_mode:
            min_d += 1.0
            max_d += 2.0
        delay = random.uniform(min_d, max_d) * self.delay_multiplier  # noqa: S311
        if delay > 0:
            await self._pause(delay)
        if self.batch_count >= self.cfg.pace.batch_size:
            pause = random.uniform(self.cfg.pace.batch_pause_min, self.cfg.pace.batch_pause_max)  # noqa: S311
            logger.info("Batch cooldown pause: %.1fs to protect account from rate limits", pause)
            self.batch_count = 0
            await self._pause(pause)

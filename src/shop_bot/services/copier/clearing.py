from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from typing import TYPE_CHECKING, Any

from telethon import types
from telethon.errors import ChatAdminRequiredError, FloodWaitError, RPCError

from shop_bot.services.copier.config import CopierConfig
from shop_bot.services.copier.sender import check_delete_rights_error, delete_messages_batch

logger = logging.getLogger(__name__)


class ClearMixin:
    writer: Any
    cfg: CopierConfig
    is_bot: bool
    target_entity: Any
    cancel_event: asyncio.Event
    boundary_cb: Callable[[int], Awaitable[None]] | None
    if TYPE_CHECKING:

        async def _handle_flood(self, exc: FloodWaitError) -> None: ...

        async def _send_entities(
            self, call: Callable[[list[Any]], Awaitable[Any]], entities: list[Any]
        ) -> Any: ...

    async def _top_message_id(self) -> int:
        if self.is_bot:
            probe = await self._send_entities(
                lambda _e: self.writer.send_message(self.target_entity, "🔄", silent=True), []
            )
            await delete_messages_batch(
                self.writer, self.target_entity, [probe.id], self.cancel_event, self._handle_flood
            )
            return int(probe.id) - 1
        async for message in self.writer.iter_messages(self.target_entity, limit=1):
            return int(message.id)
        return 0

    async def _compute_boundary(self) -> int:
        if self.cfg.delete_before_id is not None:
            return self.cfg.delete_before_id
        boundary = await self._top_message_id() + 1
        if self.boundary_cb:
            await self.boundary_cb(boundary)
        return boundary

    async def _get_by_ids(self, ids: list[int]) -> list[Any]:
        while True:
            if self.cancel_event.is_set():
                raise asyncio.CancelledError()
            try:
                found = await self.writer.get_messages(self.target_entity, ids=ids)
                break
            except FloodWaitError as exc:
                await self._handle_flood(exc)
        found = found if isinstance(found, list) else [found]
        return [m for m in found if m is not None and not isinstance(m, types.MessageEmpty)]

    async def _target_messages(self, before_id: int | None) -> AsyncIterator[Any]:
        if not self.is_bot:
            async for message in self.writer.iter_messages(
                self.target_entity, **({"max_id": before_id} if before_id else {})
            ):
                yield message
            return
        top = before_id - 1 if before_id else await self._top_message_id()
        for start in range(1, top + 1, 100):
            for message in await self._get_by_ids(list(range(start, min(start + 100, top + 1)))):
                yield message

    async def clear_target(self, before_id: int | None = None) -> int:
        if self.cancel_event.is_set():
            raise asyncio.CancelledError()
        before_id = before_id or self.cfg.delete_before_id
        deleted, batch = 0, []
        dfilter = self.cfg.deletion_filter
        try:
            async for message in self._target_messages(before_id):
                if self.cancel_event.is_set():
                    raise asyncio.CancelledError()
                if before_id and message.id >= before_id:
                    continue
                # Service entries ("channel created", pins) are not posts and are not counted as cleared.
                if isinstance(message, types.MessageService):
                    continue
                if dfilter is not None and not dfilter.should_delete(message.date, message.id):
                    continue
                batch.append(message.id)
                if len(batch) >= 100:
                    deleted += await delete_messages_batch(
                        self.writer,
                        self.target_entity,
                        batch,
                        self.cancel_event,
                        self._handle_flood,
                    )
                    batch = []
            if batch:
                deleted += await delete_messages_batch(
                    self.writer, self.target_entity, batch, self.cancel_event, self._handle_flood
                )
        except (ChatAdminRequiredError, RPCError) as exc:
            check_delete_rights_error(exc)
            raise
        mode_str = "выборочно" if dfilter is not None else "полная"
        logger.info("Cleared %d messages from target channel (%s)", deleted, mode_str)
        return deleted

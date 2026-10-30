"""Finding the source and target channels, and where in the source a limited copy starts."""

from __future__ import annotations

import asyncio
from typing import Any

from telethon import TelegramClient
from telethon.errors import RPCError

from shop_bot.services.copier.config import CopierConfig
from shop_bot.services.copier.media import is_noise
from shop_bot.services.copier.peer import invite_hash, join_by_invite


class ResolveMixin:
    reader: TelegramClient
    writer: TelegramClient
    cfg: CopierConfig
    cancel_event: asyncio.Event
    source_entity: Any
    target_entity: Any
    _dialogs_loaded: set[int]
    total_posts: int | None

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

    async def _estimate_posts(self, floor: int) -> int | None:
        """Posts above `floor` without a limit. Counting them exactly would read the whole channel
        (100 messages per request), so this is an estimate from one request: the channel's message
        count times the share of ids above `floor`. Albums count per item and service messages are
        included, so it can run a little high; None when Telegram does not answer."""
        try:
            latest: Any = await self.reader.get_messages(self.source_entity, limit=1)
        except (RPCError, OSError, ValueError):
            return None
        if not latest:
            return 0
        top = latest[0].id
        if top <= floor:
            return 0
        return round(getattr(latest, "total", len(latest)) * (top - floor) / top)

    async def _first_min_id(self) -> int | None:
        floor = self.cfg.resume_after_id or 0
        if self.cfg.limit is None:
            self.total_posts = await self._estimate_posts(floor)
            return floor
        posts, last_group, start = 0, None, None
        async for message in self.reader.iter_messages(self.source_entity, min_id=floor):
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
        # Walking newest first until `limit` posts is the exact count (albums as one, no noise).
        self.total_posts = posts
        return None if start is None else start - 1

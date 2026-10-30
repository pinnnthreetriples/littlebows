"""Finding the source and target channels, and where in the source a limited copy starts."""

from __future__ import annotations

import asyncio
from typing import Any

from telethon import TelegramClient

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

    async def _first_min_id(self) -> int | None:
        floor = self.cfg.resume_after_id or 0
        if self.cfg.limit is None:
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
        return None if start is None else start - 1

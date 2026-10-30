from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

from telethon import types
from telethon.helpers import TotalList

from shop_bot.services.copier.config import CopierConfig
from shop_bot.services.copier.engine import ChannelCopier


def url_button(text: str, url: str) -> types.KeyboardInlineButton:
    return types.KeyboardInlineButton(text, types.InlineButtonTypeUrl(url))


def cb_button(text: str) -> types.KeyboardInlineButton:
    return types.KeyboardInlineButton(text, types.InlineButtonTypeCallback(b"1"))


def msg(mid: int, text: str = "x", **kw: Any) -> SimpleNamespace:
    base: dict[str, Any] = {
        "id": mid,
        "text": text,
        "message": text,
        "entities": [],
        "media": None,
        "grouped_id": None,
        "action": None,
        "reply_markup": None,
        "date": datetime(2024, 1, 1, tzinfo=UTC),
    }
    return SimpleNamespace(**{**base, **kw})


class FakeClient:
    def __init__(
        self, messages: list[Any] | None = None, *, bot: bool = False, premium: bool = False
    ) -> None:
        self.messages: dict[int, Any] = {m.id: m for m in messages or []}
        self.me = SimpleNamespace(bot=bot, premium=premium)
        self.events: list[tuple[str, Any]] = []
        self.sent: list[dict[str, Any]] = []
        self.files: list[dict[str, Any]] = []
        self.deleted: list[list[int]] = []
        self.iter_calls = 0
        self.next_id = max(self.messages, default=0) + 1

    async def get_me(self) -> Any:
        return self.me

    async def iter_messages(
        self,
        _entity: Any,
        reverse: bool = False,
        min_id: int = 0,
        max_id: int = 0,
        limit: int | None = None,
    ) -> AsyncIterator[Any]:
        self.iter_calls += 1
        ids = sorted(self.messages, reverse=not reverse)
        ids = [i for i in ids if i > min_id and (not max_id or i < max_id)]
        for i in ids[:limit]:
            yield self.messages[i]

    async def get_messages(
        self, _entity: Any, ids: list[int] | None = None, limit: int | None = None
    ) -> list[Any]:
        if ids is not None:
            return [self.messages.get(i) for i in ids]
        newest = TotalList(self.messages[i] for i in sorted(self.messages, reverse=True)[:limit])
        newest.total = len(self.messages)  # what Telegram reports: all messages of the channel
        return newest

    def _post(self, **kw: Any) -> SimpleNamespace:
        m = msg(self.next_id, kw.get("text", ""))
        self.messages[m.id] = m
        self.next_id += 1
        return m

    async def send_message(self, _entity: Any, text: str, **kw: Any) -> Any:
        self.events.append(("send", text))
        self.sent.append({"text": text, **kw})
        return self._post(text=text)

    async def send_file(self, _entity: Any, file: Any, **kw: Any) -> Any:
        self.events.append(("file", file))
        self.files.append({"file": file, **kw})
        return self._post()

    async def delete_messages(self, _entity: Any, ids: list[int], revoke: bool = True) -> None:
        self.events.append(("delete", list(ids)))
        self.deleted.append(list(ids))
        for i in ids:
            self.messages.pop(i, None)


async def _noop() -> None:
    return None


def make(reader: FakeClient, writer: FakeClient, **cfg: Any) -> ChannelCopier:
    cfg = {
        "delay_min": 0,
        "delay_max": 0,
        "album_delay_min": 0,
        "album_delay_max": 0,
        "batch_pause_min": 0,
        "batch_pause_max": 0,
        **cfg,
    }
    copier = ChannelCopier(reader, writer, CopierConfig(source="s", target="t", **cfg))  # type: ignore[arg-type]
    copier._resolve_entities = _noop  # type: ignore[method-assign]
    return copier

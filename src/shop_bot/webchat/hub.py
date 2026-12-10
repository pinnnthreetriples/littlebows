"""Where the web chat's changes go: to the request that caused them, or to the open pages.

An op is one change the page applies: `{"op": "msg", "id", "body"}` (new or edited message),
`{"op": "del", "id"}`, `{"op": "toast", "text", "alert"}`, `{"op": "kb", "rows"}` (the keyboard
under the input), `{"op": "typing"}`.

While the bot answers a press or a message, its ops are collected and returned with that
request (`collect`), so the page shows the answer at once. What the bot sends later (a task it
started, a payment confirmed) goes to the user's open pages through their websockets."""

import asyncio
import contextlib
import logging
from collections.abc import Generator
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any

from aiohttp import web

logger = logging.getLogger(__name__)
Op = dict[str, Any]


@dataclass
class _Sink:
    user_id: int
    ops: list[Op] = field(default_factory=list)
    open: bool = True


_SINK: ContextVar[_Sink | None] = ContextVar("web_sink", default=None)


class Hub:
    def __init__(self) -> None:
        self._sockets: dict[int, set[web.WebSocketResponse]] = {}
        self._locks: dict[int, asyncio.Lock] = {}

    def lock(self, user_id: int) -> asyncio.Lock:
        """One update of a user at a time, as Telegram delivers them."""
        return self._locks.setdefault(user_id, asyncio.Lock())

    @contextlib.contextmanager
    def collect(self, user_id: int) -> Generator[list[Op]]:
        sink = _Sink(user_id)
        token = _SINK.set(sink)
        try:
            yield sink.ops
        finally:
            sink.open = False  # tasks started meanwhile still hold it: they go to the sockets
            _SINK.reset(token)

    async def emit(self, user_id: int, op: Op) -> None:
        sink = _SINK.get()
        if sink is not None and sink.open and sink.user_id == user_id:
            sink.ops.append(op)
            return
        await self.push(user_id, op)

    async def push(self, user_id: int, op: Op) -> None:
        for socket in list(self._sockets.get(user_id, ())):
            try:
                await socket.send_json(op)
            except (ConnectionError, RuntimeError) as error:
                logger.info("Web chat socket of %s dropped: %s", user_id, error)
                self.leave(user_id, socket)

    def join(self, user_id: int, socket: web.WebSocketResponse) -> None:
        self._sockets.setdefault(user_id, set()).add(socket)

    def leave(self, user_id: int, socket: web.WebSocketResponse) -> None:
        sockets = self._sockets.get(user_id)
        if sockets is not None:
            sockets.discard(socket)
            if not sockets:
                del self._sockets[user_id]

    async def close_all(self) -> None:
        for sockets in list(self._sockets.values()):
            for socket in list(sockets):
                await socket.close()
        self._sockets.clear()

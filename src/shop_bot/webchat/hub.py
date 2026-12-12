"""Where the web chat's changes go: to the request that caused them, or to the open pages.

An op is one change the page applies: `{"op": "msg", "id", "body"}` (new or edited message),
`{"op": "del", "id"}`, `{"op": "toast", "text", "alert"}`, `{"op": "kb", "rows"}` (the keyboard
under the input), `{"op": "typing"}`.

While the bot answers a press or a message, its ops are collected and returned with that
request (`collect`), so the page shows the answer at once. What the bot sends later (a task it
started, a payment confirmed) goes to the user's open pages through their websockets.

A socket lives as long as its session: before a push the hub asks the session version the user's
pages may have now (`Check`), and closes those of another version, or all of them when the user
is banned or has none. «Выйти на всех устройствах» and a guest gone to Telegram close them at once
(`drop`, `farewell`). A user keeps PER_USER sockets (a new one closes the oldest), the server
TOTAL."""

import asyncio
import contextlib
import logging
from collections.abc import Awaitable, Callable, Generator
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any

from aiohttp import web

logger = logging.getLogger(__name__)
Op = dict[str, Any]
# The version of the sessions a user's pages may have now; None when none may.
Check = Callable[[int], Awaitable[int | None]]
PER_USER = 5  # open pages of one user: a phone, a computer, a few tabs
TOTAL = 10_000  # open pages of everyone
ENDED = 4401  # the session ended: the page signs in again (api.js)
TOO_MANY = 4409  # a newer page of the user took this one's place: it waits to be woken (api.js)
BUSY = 1013  # the server has TOTAL sockets: try again later
DONE = 1000
GOING = 1001  # the server stops (a deploy): the page reconnects to the next one


@dataclass
class _Sink:
    user_id: int
    ops: list[Op] = field(default_factory=list)
    open: bool = True


_SINK: ContextVar[_Sink | None] = ContextVar("web_sink", default=None)


class Hub:
    def __init__(self, check: Check | None = None) -> None:
        """`check` None: every socket gets every push (tests of the hub alone)."""
        self._sockets: dict[int, dict[web.WebSocketResponse, int]] = {}  # socket: its version
        self._locks: dict[int, asyncio.Lock] = {}
        self._check = check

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

    def _collected(self, user_id: int, op: Op) -> bool:
        sink = _SINK.get()
        if sink is not None and sink.open and sink.user_id == user_id:
            sink.ops.append(op)
            return True
        return False

    async def emit(self, user_id: int, op: Op) -> None:
        if not self._collected(user_id, op):
            await self.push(user_id, op)

    async def push(self, user_id: int, op: Op) -> None:
        sockets = self._sockets.get(user_id)
        if not sockets:
            return
        if self._check is not None:
            version = await self._check(user_id)
            for socket, its in list(sockets.items()):
                if its != version:
                    await self._close(user_id, socket, ENDED)
        await self._send(user_id, op)

    async def _send(self, user_id: int, op: Op) -> None:
        for socket in list(self._sockets.get(user_id, ())):
            try:
                await socket.send_json(op)
            except (ConnectionError, RuntimeError) as error:
                logger.info("Web chat socket of %s dropped: %s", user_id, error)
                self.leave(user_id, socket)

    async def farewell(self, user_id: int, op: Op) -> None:
        """The last op of the user's pages (a guest gone to Telegram has no session left to ask
        about): to the request that caused it, or to the sockets, which then close."""
        if not self._collected(user_id, op):
            await self._send(user_id, op)
        await self.drop(user_id, DONE)

    async def join(self, user_id: int, socket: web.WebSocketResponse, version: int) -> bool:
        """False when the server has TOTAL sockets already."""
        if sum(map(len, self._sockets.values())) >= TOTAL:
            return False
        mine = self._sockets.setdefault(user_id, {})
        mine[socket] = version
        while len(mine) > PER_USER:
            await self._close(user_id, next(iter(mine)), TOO_MANY)
        return True

    def leave(self, user_id: int, socket: web.WebSocketResponse) -> None:
        sockets = self._sockets.get(user_id)
        if sockets is not None:
            sockets.pop(socket, None)
            if not sockets:
                del self._sockets[user_id]

    async def _close(self, user_id: int, socket: web.WebSocketResponse, code: int) -> None:
        self.leave(user_id, socket)
        with contextlib.suppress(ConnectionError, RuntimeError):
            await socket.close(code=code)

    async def drop(self, user_id: int, code: int = ENDED) -> None:
        """Closes the user's pages: their sessions ended."""
        for socket in list(self._sockets.get(user_id, ())):
            await self._close(user_id, socket, code)

    async def close_all(self) -> None:
        """The server stops: every page at once, which reconnects to the next one (api.js)."""
        every = [socket for sockets in self._sockets.values() for socket in sockets]
        self._sockets.clear()
        await asyncio.gather(*(s.close(code=GOING) for s in every), return_exceptions=True)

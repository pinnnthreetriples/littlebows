"""Telegram that has not answered yet: whoever waits for it must hold no database connection."""

import asyncio
from collections.abc import Coroutine
from typing import Any, cast

from aiogram import Bot
from aiogram.exceptions import TelegramNetworkError
from aiogram.methods import TelegramMethod
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlalchemy.pool import AsyncAdaptedQueuePool

from tests.handlers.harness import RecordingSession

SECONDS = 20  # a call to Telegram comes well before


class SlowTelegram(RecordingSession):
    """Every call waits until `none_held` has looked at the connections; the methods named in
    `down` then fail."""

    def __init__(self, engine: AsyncEngine, *down: str) -> None:
        super().__init__()
        self.pool = cast(AsyncAdaptedQueuePool, engine.pool)
        self.down = down
        self.asked: asyncio.Queue[str] = asyncio.Queue()
        self.answer = asyncio.Semaphore(0)

    async def make_request(
        self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None
    ) -> Any:
        name = type(method).__name__
        self.asked.put_nowait(name)
        await self.answer.acquire()
        if name in self.down:
            raise TelegramNetworkError(method, "down")
        return await super().make_request(bot, method, timeout)

    async def none_held[T](self, job: Coroutine[Any, Any, T], *expected: str) -> T:
        """Runs `job`: what it returns. At each of its calls to Telegram no connection may be
        out, and the `expected` ones must be among them."""
        task = asyncio.create_task(job)
        seen: list[tuple[str, int]] = []
        try:
            async with asyncio.timeout(SECONDS):
                while True:
                    asked = asyncio.create_task(self.asked.get())
                    await asyncio.wait({task, asked}, return_when=asyncio.FIRST_COMPLETED)
                    if not asked.done():
                        asked.cancel()
                        break
                    seen.append((asked.result(), self.pool.checkedout()))
                    self.answer.release()
                result = await task
        finally:
            task.cancel()
        held = [call for call in seen if call[1]]
        assert not held, f"(call, connections held meanwhile): {held}"
        assert set(expected) <= {name for name, _ in seen}, seen
        return result

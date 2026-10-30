from __future__ import annotations

import asyncio
import contextlib
import logging
from collections import deque
from typing import Any

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.services.copier import job
from shop_bot.services.copier.clients import POOL, TelethonPool

logger = logging.getLogger(__name__)

# One cancel event per queued or running task; the stop button sets it.
CANCEL_EVENTS: dict[int, asyncio.Event] = {}


class CopierQueue:
    """FIFO of task ids served by one background worker: one session file, one job at a time."""

    def __init__(self, pool: TelethonPool = POOL) -> None:
        self.pool = pool
        self._waiting: deque[int] = deque()
        self._wake = asyncio.Event()
        self._worker: asyncio.Task[None] | None = None
        self._resumed: set[int] = set()
        self._deps: tuple[Settings, Any, Bot] | None = None
        self.current: int | None = None
        self.warmup: asyncio.Task[Any] | None = None

    def start(self, config: Settings, sessionmaker: Any, bot: Bot) -> None:
        self._deps = (config, sessionmaker, bot)
        if self._worker is None or self._worker.done():
            self._worker = asyncio.create_task(self._loop(), name="copier-worker")

    async def stop(self) -> None:
        worker, self._worker = self._worker, None
        if worker is not None:
            worker.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await worker
        await self.pool.close()

    def enqueue(self, task_id: int, resumed: bool = False) -> int:
        """Queue a task; returns its position (0 = it starts right now)."""
        CANCEL_EVENTS.setdefault(task_id, asyncio.Event())
        if resumed:
            self._resumed.add(task_id)
        self._waiting.append(task_id)
        position = self.position(task_id) or 0
        self._wake.set()
        return position

    def position(self, task_id: int) -> int | None:
        """Place in line counting the running job as 1; 0 = running or about to start; None = unknown."""
        if task_id == self.current:
            return 0
        waiting = list(self._waiting)
        if task_id not in waiting:
            return None
        ahead = waiting.index(task_id) + (1 if self.current is not None else 0)
        return ahead + 1 if ahead else 0

    def ahead(self, task_id: int) -> list[int]:
        """Task ids that run before this one: the running job first, then the waiting ones."""
        waiting = list(self._waiting)
        if task_id not in waiting:
            return []
        running = [] if self.current is None else [self.current]
        return running + waiting[: waiting.index(task_id)]

    def cancel(self, task_id: int) -> None:
        if task_id in self._waiting:
            self._waiting.remove(task_id)
            CANCEL_EVENTS.pop(task_id, None)
            self._resumed.discard(task_id)
        elif task_id in CANCEL_EVENTS:
            CANCEL_EVENTS[task_id].set()

    async def _loop(self) -> None:
        while True:
            while not self._waiting:
                self._wake.clear()
                await self._wake.wait()
            task_id = self._waiting.popleft()
            self.current = task_id
            deps = self._deps
            try:
                if deps is not None:
                    config, sessionmaker, bot = deps
                    await job.run_task(
                        task_id,
                        config,
                        sessionmaker,
                        bot,
                        CANCEL_EVENTS.setdefault(task_id, asyncio.Event()),
                        self.pool,
                        resumed=task_id in self._resumed,
                    )
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.exception("Copier worker failed on task #%d: %s", task_id, exc)
            finally:
                self.current = None
                CANCEL_EVENTS.pop(task_id, None)
                self._resumed.discard(task_id)


QUEUE = CopierQueue()


async def resume_unfinished(sessionmaker: Any, queue: CopierQueue = QUEUE) -> int:
    """Put tasks that were pending or running at shutdown back in the queue, oldest first."""
    from shop_bot.repos.copier import CopierRepo

    async with sessionmaker() as session:
        task_ids = [t.id for t in await CopierRepo(session).unfinished()]
    for task_id in task_ids:
        queue.enqueue(task_id, resumed=True)
    return len(task_ids)


async def start_copier(
    config: Settings, sessionmaker: Any, bot: Bot, queue: CopierQueue = QUEUE
) -> None:
    """Startup hook: start the worker and re-enqueue what the last process left unfinished."""
    if not config.copier_configured:
        logger.info("Channel copier is off: TG_API_ID / TG_API_HASH are not set")
        from shop_bot.repos.copier import CopierRepo

        async with sessionmaker() as session:
            stuck = [(t.id, t.user_id) for t in await CopierRepo(session).unfinished()]
        for task_id, user_id in stuck:
            back = await job.finish_job(
                sessionmaker, task_id, "failed", error="Копирование недоступно на сервере"
            )
            if back:  # nothing was copied: the launch price goes back, and the user is told
                await job.notify_refund(bot, user_id, back)
        return
    queue.start(config, sessionmaker, bot)
    count = await resume_unfinished(sessionmaker, queue)
    if count:
        logger.info("Re-queued %d unfinished copier task(s)", count)
    # Warms the @username cache so screens can name the account without connecting.
    queue.warmup = asyncio.create_task(queue.pool.account_username(config))


async def stop_copier(queue: CopierQueue = QUEUE) -> None:
    await queue.stop()

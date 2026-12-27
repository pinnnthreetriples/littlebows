"""The preview editor's slow work, done outside the page's requests: a video fetched from Telegram
(minutes for a big one) and a piece cut out of it. The page waits 10 seconds for an answer, so a
request only starts the work and tells how it stands; the page asks again until it is done. No
database connection is held while Telegram and ffmpeg work: the players share the same few.

A video is prepared for the admin who looks at it: when he goes on to the next one, the one he left
is no longer fetched. A cut he asked for is always finished."""

import asyncio
import logging
from collections.abc import Coroutine
from typing import Any

from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.services import peek_cache, peek_studio
from shop_bot.services.errors import Notice

logger = logging.getLogger(__name__)
SWEEP = 300  # seconds between two looks for source videos nobody watches any more


class PeekJobs:
    def __init__(self, bot: Bot, maker: async_sessionmaker, config: Settings) -> None:
        self._bot, self._maker, self._config = bot, maker, config
        self._wanted: dict[int, int] = {}  # admin -> the video he looks at
        self._preparing: dict[int, asyncio.Task[peek_cache.Prepared]] = {}
        self._cutting: dict[int, asyncio.Task[str]] = {}
        self._stopping: dict[int, set[asyncio.Task[Any]]] = {}
        self._deleting: set[int] = set()
        self._tasks: set[asyncio.Task[Any]] = set()  # the cancelled ones too, until they end

    def _spawn[T](self, work: Coroutine[Any, Any, T]) -> asyncio.Task[T]:
        task = asyncio.create_task(work)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
        return task

    def prepared(self, admin_id: int, link_id: int) -> peek_cache.Prepared | None:
        """The video ready to be watched (or why it cannot be); None: it is being prepared."""
        if link_id in self._deleting:
            return peek_cache.failed("Видео не найдено в архиве.")
        self._wanted[admin_id] = link_id
        for other in set(self._preparing) - set(self._wanted.values()):
            self._preparing.pop(other).cancel()
        task = self._preparing.get(link_id)
        if task is None:
            ready = peek_cache.cached(self._config.peeks_dir, link_id)
            if ready is None:
                self._preparing[link_id] = self._spawn(self._prepare(link_id))
            return ready
        if not task.done():
            return None
        del self._preparing[link_id]
        return task.result()

    async def _prepare(self, link_id: int) -> peek_cache.Prepared:
        try:
            return await peek_studio.prepare(self._bot, self._maker, self._config, link_id)
        except Notice as notice:
            return peek_cache.failed(str(notice))
        except Exception:
            logger.exception("Preview editor: video %s was not prepared", link_id)
            return peek_cache.failed("Не удалось подготовить видео.")

    def cutting(self, link_id: int) -> bool:
        task = self._cutting.get(link_id)
        return task is not None and not task.done()

    def start_cut(self, admin_id: int, link_id: int, wish: peek_studio.Wish | None) -> None:
        """Cuts the owner's own piece, or the automatic one (`wish` is None)."""
        if link_id in self._deleting:
            raise Notice("Видео не найдено в архиве.")
        if self.cutting(link_id):
            raise Notice("Превью этого видео уже нарезается.")
        self._cutting[link_id] = self._spawn(self._cut(admin_id, link_id, wish))

    async def _cut(self, admin_id: int, link_id: int, wish: peek_studio.Wish | None) -> str:
        try:
            await peek_studio.save_piece(
                self._bot, self._maker, self._config, admin_id, link_id, wish
            )
        except Notice as notice:
            return str(notice)
        except Exception:
            logger.exception("Preview editor: the piece of video %s was not cut", link_id)
            return "Не удалось нарезать превью."
        return ""

    def cut_error(self, link_id: int) -> str:
        """Why the last finished cut of this video failed ("": it did not, or there was none)."""
        task = self._cutting.get(link_id)
        return task.result() if task is not None and task.done() else ""

    def forget_cut(self, link_id: int) -> None:
        """The piece was hidden: how the cut before it ended does not matter any more."""
        self._cutting.pop(link_id, None)

    def deleting(self, link_id: int) -> bool:
        return link_id in self._deleting

    def begin_delete(self, link_id: int) -> None:
        """Atomically claims `link_id` for deletion so concurrent cuts/deletes are refused."""
        if link_id in self._deleting:
            raise Notice("Это видео уже удаляется.")
        if self.cutting(link_id):
            raise Notice("Превью этого видео сейчас нарезается: подожди пару секунд и повтори.")
        self._deleting.add(link_id)

    def end_delete(self, link_id: int) -> None:
        self._deleting.discard(link_id)

    def _track_stopping(self, link_id: int, task: asyncio.Task[Any]) -> None:
        bucket = self._stopping.setdefault(link_id, set())
        bucket.add(task)

        def _cleanup(_t: asyncio.Task[Any], lid: int = link_id) -> None:
            left = self._stopping.get(lid)
            if left is not None:
                left.discard(task)
                if not left:
                    self._stopping.pop(lid, None)
            if lid in self._deleting:
                return
            peek_cache.drop_cached(self._config.peeks_dir, lid)

        task.add_done_callback(_cleanup)

    def cancel_prepare(self, link_id: int) -> asyncio.Task[peek_cache.Prepared] | None:
        """Stops any in-flight preparation of `link_id` and returns the cancelled task, if any."""
        for admin_id in [aid for aid, lid in self._wanted.items() if lid == link_id]:
            del self._wanted[admin_id]
        task = self._preparing.pop(link_id, None)
        if task is not None:
            task.cancel()
            if not task.done():
                self._track_stopping(link_id, task)
        return task

    async def stop_prepare(self, link_id: int, timeout: float = 1.0) -> None:
        """Cancels any preparation of `link_id`, waiting briefly for it to release its lock."""
        task = self.cancel_prepare(link_id)
        if task is None or task.done():
            return
        await asyncio.wait({task}, timeout=timeout)

    def drop_cached(self, link_id: int) -> None:
        """Drops cached source files for `link_id` now, or once its stopping task finishes."""
        if peek_cache.drop_cached(self._config.peeks_dir, link_id):
            return
        for task in list(self._stopping.get(link_id, ())):
            if not task.done():
                task.add_done_callback(
                    lambda _t, lid=link_id: peek_cache.drop_cached(self._config.peeks_dir, lid)
                )

    async def sweep(self) -> None:
        """The source videos leave the disk when their time is over, whether or not the editor is
        opened again."""
        while True:
            await asyncio.sleep(SWEEP)
            peek_cache.prune_cache(self._config.peeks_dir)

    async def stop(self) -> None:
        tasks = list(self._tasks)
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

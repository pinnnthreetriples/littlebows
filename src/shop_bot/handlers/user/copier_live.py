"""Keeps the copier status screen moving: one background task per chat edits it in place.

The task edits only while the chat's current screen is the status screen (the screen slots
carry the tag), and ends as soon as the user goes elsewhere, the job is over or the bot stops."""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramRetryAfter

from shop_bot.handlers.ui import edit_by_id
from shop_bot.handlers.user.copier_screen import LIVE_TAG, active_screen
from shop_bot.repos.uow import Uow
from shop_bot.services.copier.queue import QUEUE
from shop_bot.services.live_screen import SLOTS

logger = logging.getLogger(__name__)

INTERVAL = 5.0  # seconds between edits
MIN_GAP = 3.0  # never edit one chat's screen more often than this
RETRY_PAD = 1.0  # extra wait after Telegram's retry-after


@dataclass
class _State:
    shown: tuple[str, str] | None = None  # text and buttons of the last edit
    last_edit: float = float("-inf")
    blocked_until: float = 0.0
    frame: int = 0


class StatusUpdater:
    def __init__(
        self,
        interval: float = INTERVAL,
        min_gap: float = MIN_GAP,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.interval, self.min_gap, self.clock = interval, min_gap, clock
        self._tasks: dict[int, asyncio.Task[None]] = {}

    def ensure(self, bot: Bot, chat_id: int, sessionmaker: Any) -> None:
        """Starts the chat's updater unless one is running already (no duplicates)."""
        task = self._tasks.get(chat_id)
        if task is None or task.done():
            self._tasks[chat_id] = asyncio.create_task(
                self._run(bot, chat_id, sessionmaker), name=f"copier-status-{chat_id}"
            )

    async def stop(self) -> None:
        tasks, self._tasks = list(self._tasks.values()), {}
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

    async def _current(self, chat_id: int) -> int | None:
        """The status screen's message id while it is the chat's current screen, else None."""
        ids = await SLOTS.ids(chat_id)
        return ids[0] if ids and await SLOTS.tag(chat_id) == LIVE_TAG else None

    async def _screen(self, sessionmaker: Any, chat_id: int, frame: int) -> Any:
        async with sessionmaker() as session:
            uow = Uow(session)
            task = await uow.copier.active_for_user(chat_id)
            if task is None:
                return None  # the job ended: its report takes the screen over
            ahead = await uow.copier.get_many(QUEUE.ahead(task.id))
            return await active_screen(uow, task, ahead, frame)

    async def _run(self, bot: Bot, chat_id: int, sessionmaker: Any) -> None:
        state = _State()
        try:
            while True:
                await asyncio.sleep(self.interval)
                state.frame += 1
                if not await self._tick(bot, chat_id, sessionmaker, state):
                    return
        finally:
            if self._tasks.get(chat_id) is asyncio.current_task():
                del self._tasks[chat_id]

    async def _tick(self, bot: Bot, chat_id: int, sessionmaker: Any, state: _State) -> bool:
        """One round; False ends the updater (the user left, the job ended, the screen is gone)."""
        if await self._current(chat_id) is None:
            return False
        screen = await self._screen(sessionmaker, chat_id, state.frame)
        if screen is None:
            return False
        now = self.clock()
        key = (screen.text, repr(screen.rows))
        if now < state.blocked_until or now - state.last_edit < self.min_gap or key == state.shown:
            return True
        message_id = await self._current(chat_id)  # the user may have moved on meanwhile
        if message_id is None:
            return False
        try:
            if not await edit_by_id(bot, chat_id, message_id, screen):
                return False
        except TelegramRetryAfter as exc:
            state.blocked_until = self.clock() + exc.retry_after + RETRY_PAD
            logger.info("Status edit limited for %ss in chat %s", exc.retry_after, chat_id)
            return True
        except TelegramAPIError as exc:
            logger.info("Status screen of chat %s cannot be edited: %s", chat_id, exc)
            return False
        state.shown, state.last_edit = key, self.clock()
        return True


UPDATER = StatusUpdater()

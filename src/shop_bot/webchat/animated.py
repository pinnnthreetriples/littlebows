"""Ordinary emoji drawn as Telegram draws them alone in a message: animated. On the site every
emoji the bot shows moves (static/emoji.js).

The animations are the stickers of Telegram's public set AnimatedEmojies, one per emoji (TGS),
read with getStickerSet through the shop bot. The set is asked once a day, or again a while
after it failed; a sticker is downloaded the first time a page asks for its emoji and kept with
the custom emoji (emoji.py, the same limits), as `u<key>`.

An emoji's key is its code points in hex, joined by "-", without U+FE0F (the set writes ❤️ and
❤ alike): "2764" for ❤️, "1f468-200d-1f4bb" for 👨‍💻. An emoji with a skin tone the set does not
have keeps its plain look rather than another colour."""

import asyncio
import logging
import re
import time
from pathlib import Path

from aiogram.exceptions import TelegramAPIError, TelegramRetryAfter
from aiogram.types import Sticker

from shop_bot.webchat.emoji import FAILED_SECONDS, Emoji, cached
from shop_bot.webchat.files import Missing

logger = logging.getLogger(__name__)

SET_NAME = "AnimatedEmojies"
SET_SECONDS = 86400  # how long the set read is trusted
KEY = re.compile(r"[0-9a-f]{2,6}(?:-[0-9a-f]{2,6}){0,9}")
SELECTOR = "️"  # "show as emoji": the same emoji with or without it


def key_of(emoji: str) -> str:
    return "-".join(f"{ord(char):x}" for char in emoji if char != SELECTOR)


def valid(key: str) -> bool:
    return KEY.fullmatch(key) is not None


def name_of(key: str) -> str:
    return f"u{key}"  # never a custom emoji's id, which is all digits


class Animated:
    """The set's stickers by key; downloads go through `emoji` (its bot, its parallel limit)."""

    def __init__(self, emoji: Emoji) -> None:
        self.emoji = emoji
        self._stickers: dict[str, Sticker] = {}
        self._fresh_until = 0.0  # the set is asked again after this
        self._reading: asyncio.Task[None] | None = None
        self._waiting: dict[str, asyncio.Task[Path | None]] = {}
        self._failed: dict[str, float] = {}

    async def keys(self) -> list[str]:
        """The emoji that have an animation; none while the set cannot be read."""
        return sorted(await self._known())

    def _read_done(self, _task: asyncio.Task[None]) -> None:
        self._reading = None

    async def path(self, key: str) -> Path:
        """The animation's file on this server; Missing when there is none."""
        found = cached(name_of(key))
        if found is not None:
            found.touch()
            return found
        sticker = (await self._known()).get(key)
        if sticker is None or time.monotonic() < self._failed.get(key, 0.0):
            raise Missing(key)
        task = self._waiting.get(key)
        if task is None:
            task = asyncio.create_task(self.emoji.saved(name_of(key), sticker))
            self._waiting[key] = task
            task.add_done_callback(lambda _done: self._waiting.pop(key, None))
        path = await asyncio.shield(task)
        if path is None:
            self._failed[key] = time.monotonic() + FAILED_SECONDS
            raise Missing(key)
        return path

    async def _known(self) -> dict[str, Sticker]:
        if time.monotonic() >= self._fresh_until:
            if self._reading is None:
                self._reading = asyncio.create_task(self._read())
                self._reading.add_done_callback(self._read_done)
            await asyncio.shield(self._reading)
        return self._stickers

    async def _read(self) -> None:
        try:
            found = await self.emoji.bot.get_sticker_set(name=SET_NAME)
        except TelegramRetryAfter as error:
            self._fresh_until = time.monotonic() + error.retry_after
            return
        except TelegramAPIError as error:
            logger.info("Animated emoji not read: %s", error)
            self._fresh_until = time.monotonic() + FAILED_SECONDS
            return
        stickers: dict[str, Sticker] = {}
        for sticker in found.stickers:
            if sticker.emoji:
                stickers.setdefault(key_of(sticker.emoji), sticker)
        self._stickers = stickers
        self._fresh_until = time.monotonic() + SET_SECONDS

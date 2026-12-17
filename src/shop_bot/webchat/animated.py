"""Ordinary emoji drawn as Telegram draws them alone in a message: animated. On the site every
emoji the bot shows moves (static/emoji.js).

The animations are the stickers of Telegram's public set AnimatedEmojies, one per emoji (TGS);
an emoji it lacks (🎰, 🎁, ⬅️…) is taken from the next set of SETS that has it, a public custom
emoji set. The sets are read with getStickerSet through the shop bot once a day, or
again a while after none could be read; a set that cannot be read keeps what it gave last time.
A sticker is downloaded the first time a page asks for its emoji and kept with the custom emoji
(emoji.py, the same limits and drawing), as `u<key>`.

An emoji's key is its code points in hex, joined by "-", without U+FE0F (the set writes ❤️ and
❤ alike): "2764" for ❤️, "1f468-200d-1f4bb" for 👨‍💻. An emoji with a skin tone the set does not
have keeps its plain look rather than another colour."""

import asyncio
import logging
import re
import time
from pathlib import Path

from aiogram.exceptions import TelegramAPIError, TelegramNetworkError, TelegramRetryAfter
from aiogram.types import Sticker, StickerSet

from shop_bot.webchat.emoji import FAILED_SECONDS, Emoji, kept
from shop_bot.webchat.files import Missing

logger = logging.getLogger(__name__)

# The first set that has an emoji gives its animation: Telegram's own (AnimatedEmojies, and
# RestrictedEmoji, its custom emoji in the same Apple-like look), then Twemoji's animated emoji
# by @HiEmoji (CC-BY 4.0, like the flags of chat.css) for the objects and symbols Telegram never
# animated: 🎰, 🌐, ⬅️, 💳… Only moving stickers in their own colours count: a static one or one
# repainted in the text's colour is no animation of the emoji.
SETS = (
    "AnimatedEmojies",
    "RestrictedEmoji",
    "TwemojiActivities",
    "TwemojiObjects1",
    "TwemojiObjects2",
    "TwemojiSymbols1",
    "TwemojiSymbols2",
    "TwemojiTravel",
    "TwemojiTimeWeather",
)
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
        self._sets: dict[str, dict[str, Sticker]] = {}  # each set's stickers, as last read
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
        found = kept(name_of(key))
        if found is not None:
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
        bot = self.emoji.bot
        got = await asyncio.gather(
            *(bot.get_sticker_set(name=name) for name in SETS), return_exceptions=True
        )
        waits = [e.retry_after for e in got if isinstance(e, TelegramRetryAfter)]
        if waits:
            self._fresh_until = time.monotonic() + max(waits)
            return
        lost = False  # a set Telegram could not be reached for: asked again soon
        for name, found in zip(SETS, got, strict=True):
            lost = lost or isinstance(found, TelegramNetworkError)
            if isinstance(found, StickerSet):
                self._sets[name] = moving(found.stickers)
            elif isinstance(found, TelegramAPIError):
                logger.warning("Animated emoji set %s not read: %s", name, found)
            elif isinstance(found, BaseException):
                raise found
        self._stickers = {}
        for name in SETS:
            before = len(self._stickers)
            for key, sticker in self._sets.get(name, {}).items():
                self._stickers.setdefault(key, sticker)
            logger.info("Animated emoji set %s: %d emoji", name, len(self._stickers) - before)
        wait = SET_SECONDS if self._sets and not lost else FAILED_SECONDS
        self._fresh_until = time.monotonic() + wait


def moving(stickers: list[Sticker]) -> dict[str, Sticker]:
    """A set's animated stickers by their emoji's key, the first of each."""
    found: dict[str, Sticker] = {}
    for sticker in stickers:
        if sticker.emoji and (sticker.is_animated or sticker.is_video):
            if not sticker.needs_repainting:
                found.setdefault(key_of(sticker.emoji), sticker)
    return found

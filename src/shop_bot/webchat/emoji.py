"""Telegram Premium's custom emoji on the web chat: a button's icon, an emoji in a text.

The page asks for an emoji by its id (routes.py); the shop bot finds its sticker
(getCustomEmojiStickers: the ids asked within a moment share one call), downloads the file once
and keeps it in data/web_emoji, named by the id and the kind: a WebP picture or a WEBM video. A
TGS animation (gzipped Lottie JSON) is drawn once into an animated WebP (render.py), at most
RENDERS at a time, in threads; a Lottie kept unzipped by an older version is drawn when it is
first asked for.

An id Telegram does not know, or a file that failed, is not asked again for a while; when
Telegram says to wait (flood control), nothing is asked until then."""

import asyncio
import logging
import time
import zlib
from pathlib import Path

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramRetryAfter
from aiogram.types import Sticker
from aiohttp import ClientError

from shop_bot.webchat import render
from shop_bot.webchat.files import Missing

logger = logging.getLogger(__name__)

CACHE = Path("data/web_emoji")
CACHE_KEEP = 3000  # files; the least recently used go first
TYPES = {".webp": "image/webp", ".webm": "video/webm"}
OLD = ".json"  # a Lottie as an older version kept it
MAX_ID = 20  # digits: an id is a 64-bit number
BATCH = 200  # ids per getCustomEmojiStickers, Telegram's limit
GATHER_SECONDS = 0.05  # how long the first id waits for others to share its call
PARALLEL = 4  # downloads at once
MAX_FILE = 1024 * 1024  # a custom emoji's file is a few dozen KB
MAX_LOTTIE = 4 * 1024 * 1024  # unzipped: a TGS that grows past this is refused
FAILED_SECONDS = 300
RENDERS = 2  # Lottie drawn at once, each in a thread


def valid(emoji_id: str) -> bool:
    return emoji_id.isascii() and emoji_id.isdigit() and 0 < len(emoji_id) <= MAX_ID


def cached(emoji_id: str) -> Path | None:
    for suffix in (*TYPES, OLD):
        path = CACHE / f"{emoji_id}{suffix}"
        if path.is_file():
            return path
    return None


def suffix_of(sticker: Sticker) -> str:
    return ".webm" if sticker.is_video else ".webp"  # a TGS is drawn into a WebP


def lottie(data: bytes) -> bytes:
    """A TGS unzipped; Missing when it is no gzip or unzips to more than MAX_LOTTIE."""
    unzip = zlib.decompressobj(wbits=16 + zlib.MAX_WBITS)
    try:
        found = unzip.decompress(data, MAX_LOTTIE)
    except zlib.error as error:
        raise Missing("not a TGS") from error
    if unzip.unconsumed_tail or not unzip.eof or not found.lstrip().startswith(b"{"):
        raise Missing("not a TGS")
    return found


def _keep(emoji_id: str, suffix: str, data: bytes) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / f"{emoji_id}{suffix}"
    part = path.with_name(f"{path.name}.part")
    part.write_bytes(data)
    part.replace(path)
    files = sorted(CACHE.iterdir(), key=lambda p: p.stat().st_mtime)
    for old in files[: max(0, len(files) - CACHE_KEEP)]:
        old.unlink(missing_ok=True)
    return path


class Emoji:
    """Finds and keeps custom emoji through `bot`, the shop bot (the web chat's own bot only
    pretends to send)."""

    def __init__(self, bot: Bot) -> None:
        self.bot = bot
        self._waiting: dict[str, asyncio.Future[Path | None]] = {}
        self._queue: list[str] = []
        self._failed: dict[str, float] = {}
        self._quiet_until = 0.0
        self._tasks: set[asyncio.Task[None]] = set()
        self._parallel = asyncio.Semaphore(PARALLEL)
        self._drawing = asyncio.Semaphore(RENDERS)
        self._redrawn: dict[str, asyncio.Task[Path | None]] = {}

    async def kept(self, name: str) -> Path | None:
        """The file kept under `name`, ready to serve (an old Lottie is drawn first); None when
        there is none or it cannot be drawn."""
        found = cached(name)
        if found is None or found.suffix != OLD:
            if found is not None:
                found.touch()
            return found
        task = self._redrawn.get(name)
        if task is None:
            task = asyncio.create_task(self._redraw(found))
            self._redrawn[name] = task
            task.add_done_callback(lambda _done: self._redrawn.pop(name, None))
        return await asyncio.shield(task)

    async def _redraw(self, old: Path) -> Path | None:
        try:
            data = await self.drawn(old.read_bytes())
        except (Missing, OSError, ValueError) as error:
            logger.info("Emoji %s not drawn: %s", old.stem, error)
            old.unlink(missing_ok=True)  # Telegram's file is asked again, a while later
            return None
        path = _keep(old.stem, ".webp", data)
        old.unlink(missing_ok=True)
        return path

    async def drawn(self, lottie: bytes) -> bytes:
        """A Lottie drawn into an animated WebP, in a thread; Missing when it cannot be."""
        async with self._drawing:
            return await asyncio.to_thread(render.webp, lottie)

    async def path(self, emoji_id: str) -> Path:
        """The emoji's file on this server; Missing when Telegram does not give it."""
        found = await self.kept(emoji_id)
        if found is not None:
            return found
        now = time.monotonic()
        if now < self._quiet_until or now < self._failed.get(emoji_id, 0.0):
            raise Missing(emoji_id)
        future = self._waiting.get(emoji_id) or self._ask(emoji_id)
        path = await asyncio.shield(future)
        if path is None:
            raise Missing(emoji_id)
        return path

    def _ask(self, emoji_id: str) -> asyncio.Future[Path | None]:
        future = asyncio.get_running_loop().create_future()
        self._waiting[emoji_id] = future
        self._queue.append(emoji_id)
        if len(self._queue) == 1:  # the first of a new batch: it gathers the others
            task = asyncio.create_task(self._gathered())
            self._tasks.add(task)
            task.add_done_callback(self._tasks.discard)
        return future

    async def _gathered(self) -> None:
        await asyncio.sleep(GATHER_SECONDS)
        while self._queue:
            ids, self._queue = self._queue[:BATCH], self._queue[BATCH:]
            await self._fetch(ids)

    async def _fetch(self, ids: list[str]) -> None:
        paths: dict[str, Path | None] = {}
        try:
            stickers = {s.custom_emoji_id: s for s in await self._stickers(ids)}
            got = await asyncio.gather(*(self.saved(i, stickers.get(i)) for i in ids))
            paths = dict(zip(ids, got, strict=True))
        finally:
            until = time.monotonic() + FAILED_SECONDS
            for emoji_id in ids:
                path = paths.get(emoji_id)
                if path is None:
                    self._failed[emoji_id] = until
                future = self._waiting.pop(emoji_id)
                if not future.done():
                    future.set_result(path)
            if len(self._failed) > 10_000:  # forget the old failures
                now = time.monotonic()
                self._failed = {k: v for k, v in self._failed.items() if v > now}

    async def _stickers(self, ids: list[str]) -> list[Sticker]:
        if time.monotonic() < self._quiet_until:
            return []
        try:
            return await self.bot.get_custom_emoji_stickers(custom_emoji_ids=ids)
        except TelegramRetryAfter as error:
            self._quiet_until = time.monotonic() + error.retry_after
        except TelegramBadRequest as error:
            if len(ids) > 1:  # one bad id spoils the call: each is asked alone
                return [s for i in ids for s in await self._stickers([i])]
            logger.info("Custom emoji %s not found: %s", ids[0], error)
        except TelegramAPIError as error:
            logger.info("Custom emoji not asked: %s", error)
        return []

    async def saved(self, emoji_id: str, sticker: Sticker | None) -> Path | None:
        """The sticker's file, kept under the name `emoji_id`; None when it could not be."""
        if sticker is None:
            return None
        try:
            async with self._parallel:
                data = await self._download(sticker.file_id)
            if sticker.is_animated:
                data = await self.drawn(lottie(data))
            return _keep(emoji_id, suffix_of(sticker), data)
        except (Missing, TelegramAPIError, ClientError, OSError, ValueError) as error:
            logger.info("Custom emoji %s not fetched: %s", emoji_id, error)
            return None

    async def _download(self, file_id: str) -> bytes:
        found = await self.bot.get_file(file_id)
        if not found.file_path or (found.file_size or 0) > MAX_FILE:
            raise Missing(file_id)
        loaded = await self.bot.download_file(found.file_path)
        if loaded is None:
            raise Missing(file_id)
        data = loaded.read()
        if len(data) > MAX_FILE:
            raise Missing(file_id)
        return data

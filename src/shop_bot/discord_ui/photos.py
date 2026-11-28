"""The photo of a screen: a Telegram file_id downloaded once into a local cache.

Discord cannot show a Telegram file_id, so the picture is fetched through the aiogram bot and
attached to the message (`attachment://` in the embed)."""

import asyncio
import hashlib
import logging
from pathlib import Path

from aiogram import Bot

log = logging.getLogger(__name__)

DEFAULT_DIR = Path("data/discord_photos")


class Photos:
    def __init__(self, bot: Bot, cache_dir: Path = DEFAULT_DIR) -> None:
        self.bot = bot
        self.cache_dir = cache_dir
        self._locks: dict[str, asyncio.Lock] = {}

    def _path(self, file_id: str) -> Path:
        digest = hashlib.sha256(file_id.encode()).hexdigest()[:40]
        return self.cache_dir / f"{digest}.jpg"

    async def photo_url(self, file_id: str) -> str | None:
        """The local path of the picture (the name says URL for what a Discord message would
        link to; here it is a file to attach). None when it could not be fetched."""
        path = self._path(file_id)
        if path.exists():
            return str(path)
        lock = self._locks.setdefault(path.name, asyncio.Lock())
        async with lock:
            if path.exists():  # another click fetched it while this one waited
                return str(path)
            try:
                return await self._download(file_id, path)
            except Exception as error:
                log.warning("discord: photo %s could not be downloaded: %s", path.name, error)
                return None
            finally:
                self._locks.pop(path.name, None)

    async def _download(self, file_id: str, path: Path) -> str:
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        info = await self.bot.get_file(file_id)
        if not info.file_path:
            raise ValueError("Telegram returned no file path")
        part = path.with_suffix(".part")
        await self.bot.download_file(info.file_path, destination=part)
        part.replace(path)
        return str(path)

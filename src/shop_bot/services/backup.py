"""Full backup: SQLite snapshot plus every picture, GIF and video as a file, so that a new bot
token can reuse them."""

import asyncio
import json
import logging
import sqlite3
import zipfile
from contextlib import closing
from datetime import datetime
from io import BytesIO
from pathlib import Path

import aiohttp
from aiogram import Bot
from aiogram.exceptions import TelegramAPIError

from shop_bot.repos.settings_list import SECRETS
from shop_bot.repos.uow import Uow

logger = logging.getLogger(__name__)
MANIFEST = "manifest.json"
DB_NAME = "bot.db"
_HAS_BROADCASTS = "SELECT 1 FROM sqlite_master WHERE name = 'one_off_broadcasts'"


def sqlite_path(database_url: str) -> Path:
    return Path(database_url.split(":///", 1)[1])


def _snapshot(source: Path) -> bytes:
    with (
        closing(sqlite3.connect(f"file:{source}?mode=ro", uri=True)) as conn,
        closing(sqlite3.connect(":memory:")) as target,
    ):
        conn.backup(target)
        # The archive goes to every admin and may be restored elsewhere: no bot tokens or passwords in it.
        marks = ", ".join("?" * len(SECRETS))
        target.execute(f"DELETE FROM settings WHERE key IN ({marks})", SECRETS)  # noqa: S608
        # A broadcast half sent by then would be sent again by the restored bot.
        if target.execute(_HAS_BROADCASTS).fetchone():
            target.execute("DELETE FROM one_off_broadcasts")
        target.commit()
        return bytes(target.serialize())


EXTENSIONS = {"photo": ".jpg", "animation": ".mp4", "video": ".mp4"}


async def collect_file_ids(uow: Uow) -> dict[str, str]:
    """The media of the screens: file id -> kind (photo, animation, video)."""
    return {s.photo_file_id: s.media_kind for s in await uow.screens.all() if s.photo_file_id}


# Errors of the file download itself: their text holds the download URL with the bot token.
DOWNLOAD_ERRORS = (TelegramAPIError, aiohttp.ClientError, TimeoutError)


async def _download(bot: Bot, file_id: str) -> bytes | None:
    """One image that cannot be fetched is skipped, the rest of the backup goes on."""
    try:
        buffer = await bot.download(file_id)
    except DOWNLOAD_ERRORS as error:
        logger.warning("Backup skipped file %s: %s", file_id, type(error).__name__)
        return None
    return buffer.read() if buffer else None


def _zip(files: list[tuple[str, bytes]]) -> bytes:
    """Takes the files out of the list as it goes, so that none is held both packed and unpacked."""
    out = BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        while files:
            archive.writestr(*files.pop(0))
    return out.getvalue()


async def build_archive(bot: Bot, uow: Uow, database_url: str) -> tuple[bytes, int, int]:
    files = [(DB_NAME, await asyncio.to_thread(_snapshot, sqlite_path(database_url)))]
    kinds = await collect_file_ids(uow)
    file_ids = sorted(kinds)
    manifest: dict[str, str] = {}
    for index, file_id in enumerate(file_ids):
        content = await _download(bot, file_id)
        if content is None:
            continue
        name = f"media/{index:04d}{EXTENSIONS.get(kinds[file_id], '.jpg')}"
        files.append((name, content))
        manifest[file_id] = name
    about = json.dumps(
        {
            "created": datetime.now().isoformat(timespec="seconds"),
            "files": manifest,
            "kinds": {file_id: kinds[file_id] for file_id in manifest},
        },
        ensure_ascii=False,
        indent=1,
    )
    files.append((MANIFEST, about.encode()))
    return await asyncio.to_thread(_zip, files), len(manifest), len(file_ids)

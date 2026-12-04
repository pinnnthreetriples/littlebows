"""Restore a backup archive onto a (possibly new) bot token.

Usage: python -m shop_bot.restore path/to/backup.zip

Pictures, GIFs and videos are re-uploaded through the current bot to the first admin, because
Telegram file ids belong to the bot that received them. A backup made before screens could hold
a GIF or a video has no kinds: everything in it is a photo.
"""

import asyncio
import json
import logging
import sqlite3
import sys
import zipfile
from contextlib import closing
from pathlib import Path

from aiogram import Bot
from aiogram.types import BufferedInputFile, Message

from shop_bot.config import Settings
from shop_bot.services.backup import DB_NAME, MANIFEST, sqlite_path

logger = logging.getLogger(__name__)
PHOTO_COLUMNS = (
    ("screens", "photo_file_id"),
    ("screen_versions", "photo_file_id"),
)


async def _upload(bot: Bot, chat_id: int, upload: BufferedInputFile, kind: str) -> Message:
    if kind == "animation":
        return await bot.send_animation(chat_id, upload, disable_notification=True)
    if kind == "video":
        return await bot.send_video(chat_id, upload, disable_notification=True)
    return await bot.send_photo(chat_id, upload, disable_notification=True)


def _file_id(message: Message, kind: str) -> str | None:
    if kind == "animation":
        return message.animation.file_id if message.animation else None
    if kind == "video":
        return message.video.file_id if message.video else None
    return message.photo[-1].file_id if message.photo else None


async def reupload(bot: Bot, chat_id: int, archive: zipfile.ZipFile) -> dict[str, str]:
    manifest = json.loads(archive.read(MANIFEST))
    kinds: dict[str, str] = manifest.get("kinds", {})
    mapping: dict[str, str] = {}
    for old_id, name in manifest["files"].items():
        upload = BufferedInputFile(archive.read(name), filename=Path(name).name)
        kind = kinds.get(old_id, "photo")
        message = await _upload(bot, chat_id, upload, kind)
        new_id = _file_id(message, kind)
        if new_id:
            mapping[old_id] = new_id
        await bot.delete_message(chat_id, message.message_id)
    return mapping


def rewrite_ids(db_path: Path, mapping: dict[str, str]) -> None:
    with closing(sqlite3.connect(db_path)) as conn, conn:
        for table, column in PHOTO_COLUMNS:
            for old_id, new_id in mapping.items():
                conn.execute(
                    f"UPDATE {table} SET {column} = ? WHERE {column} = ?",  # noqa: S608
                    (new_id, old_id),
                )


async def restore(archive_path: Path) -> None:
    config = Settings()  # type: ignore[call-arg]
    db_path = sqlite_path(config.database_url)
    if db_path.exists():
        raise SystemExit(f"{db_path} уже существует. Переименуйте его перед восстановлением.")
    db_path.parent.mkdir(parents=True, exist_ok=True)
    bot = Bot(config.bot_token.get_secret_value())
    try:
        with zipfile.ZipFile(archive_path) as archive:
            db_path.write_bytes(archive.read(DB_NAME))
            mapping = await reupload(bot, min(config.admin_ids), archive)
        rewrite_ids(db_path, mapping)
        logger.info("Restored %s, re-uploaded %d files", db_path, len(mapping))
    finally:
        await bot.session.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python -m shop_bot.restore backup.zip")
    asyncio.run(restore(Path(sys.argv[1])))

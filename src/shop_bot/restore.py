"""Restore a backup archive onto a (possibly new) bot token.

Usage: python -m shop_bot.restore path/to/backup.zip

Images are re-uploaded through the current bot to the first admin, because Telegram file ids
belong to the bot that received them.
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
from aiogram.types import BufferedInputFile

from shop_bot.config import Settings
from shop_bot.services.backup import DB_NAME, MANIFEST, sqlite_path

logger = logging.getLogger(__name__)
PHOTO_COLUMNS = (
    ("screens", "photo_file_id"),
    ("screen_versions", "photo_file_id"),
    ("products", "photo_file_id"),
)


async def reupload(bot: Bot, chat_id: int, archive: zipfile.ZipFile) -> dict[str, str]:
    files: dict[str, str] = json.loads(archive.read(MANIFEST))["files"]
    mapping: dict[str, str] = {}
    for old_id, name in files.items():
        upload = BufferedInputFile(archive.read(name), filename=Path(name).name)
        message = await bot.send_photo(chat_id, upload, disable_notification=True)
        if message.photo:
            mapping[old_id] = message.photo[-1].file_id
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
        logger.info("Restored %s, re-uploaded %d images", db_path, len(mapping))
    finally:
        await bot.session.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python -m shop_bot.restore backup.zip")
    asyncio.run(restore(Path(sys.argv[1])))

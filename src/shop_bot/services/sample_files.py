"""The files of the preview videos on our disk (`Settings.samples_dir`, outside git).

The bot downloads a file from Telegram once; the Mini App then gets it from our server. A bot can
download files of at most 20 MB (Bot API, getFile: «The maximum file size to download is 20 MB»):
a bigger one is refused before anything is written. Every file gets a new random name, so a
replaced video or cover has a new address and no cache can show the old one."""

import logging
import secrets
from pathlib import Path

from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest

logger = logging.getLogger(__name__)

MAX_MB = 20
MAX_BYTES = MAX_MB * 1024 * 1024
VIDEO_TYPES = {"video/mp4": ".mp4", "video/quicktime": ".mov", "video/webm": ".webm"}
COVER_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
COVER_EXT = ".jpg"  # Telegram serves photos and thumbnails as JPEG


class TooBig(Exception):
    """The file is over what the Bot API lets a bot download."""


def folder(root: Path) -> Path:
    root.mkdir(parents=True, exist_ok=True)
    return root


def new_name(prefix: str, ext: str) -> str:
    return f"{prefix}-{secrets.token_hex(8)}{ext}"


def path_of(root: Path, name: str | None) -> Path | None:
    """The file `name` inside `root`, None when there is no such file or it would be outside."""
    if not name or "/" in name or "\\" in name:
        return None
    base = root.resolve()
    path = (base / name).resolve()
    return path if path.parent == base and path.is_file() else None


async def download(bot: Bot, file_id: str, size: int | None, root: Path, name: str) -> None:
    """Downloads a Telegram file into `root/name`; raises TooBig over the limit."""
    if size and size > MAX_BYTES:
        raise TooBig
    target = folder(root) / name
    part = target.with_name(name + ".part")
    try:
        await bot.download(file_id, destination=part)
    except TelegramBadRequest as error:
        part.unlink(missing_ok=True)
        if "too big" in str(error).lower():
            raise TooBig from error
        raise
    part.replace(target)


def remove(root: Path, *names: str | None) -> None:
    """Deletes these files of `root`; a missing one is fine."""
    for name in names:
        if name and "/" not in name and "\\" not in name:
            try:
                (root / name).unlink(missing_ok=True)
            except OSError as error:
                logger.warning("Sample file %s is not deleted: %s", name, error)

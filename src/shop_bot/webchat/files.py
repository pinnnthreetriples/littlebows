"""The pictures and videos of the web chat's messages.

A message names its file by a `ref`: a Telegram file id, or `up:<sha256>` for a picture the bot
drew and uploaded as bytes (kept in data/web_files). The page gets a signed address for a ref
(`url_for`); the server fetches a Telegram file through the Bot API once and keeps a copy
(data/web_cache). The Bot API hands out files up to 20 MB: a bigger one is not shown.
Both folders get a file under a temporary name (PART) first, so a name there is a whole file."""

import base64
import hashlib
import hmac
import logging
import os
import secrets
import time
from collections.abc import Generator
from contextlib import contextmanager
from pathlib import Path

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import BufferedInputFile, FSInputFile, InputFile
from aiohttp import ClientError

from shop_bot.webchat.missing import Missing

logger = logging.getLogger(__name__)

UPLOADS = Path("data/web_files")
CACHE = Path("data/web_cache")
CACHE_KEEP = 400  # files; the least recently used go first
PART = ".part"  # a file being written
PART_SECONDS = 3600  # one not written to for this long was left by a killed process
URL_SECONDS = 24 * 3600
# An address lasts to the end of the hour after URL_SECONDS: the same file has the same address
# for an hour, so a reload takes the picture from the browser's cache.
URL_STEP = 3600
UPLOAD_PREFIX = "up:"
TYPES = {"photo": "image/jpeg", "video": "video/mp4", "animation": "video/mp4"}


@contextmanager
def _whole(path: Path) -> Generator[Path]:
    """A name of its own to write to: `path` appears only when the writing ended well."""
    part = path.with_name(f"{path.name}.{secrets.token_hex(4)}{PART}")
    try:
        yield part
        os.replace(part, path)
    finally:
        part.unlink(missing_ok=True)


def ref_of(source: str | InputFile | None) -> str | None:
    """The ref of what the bot sent: a file id as it is, bytes saved under their hash."""
    if isinstance(source, str):
        return source
    if isinstance(source, BufferedInputFile):
        data = source.data
    elif isinstance(source, FSInputFile):
        data = Path(source.path).read_bytes()
    else:
        return None
    digest = hashlib.sha256(data).hexdigest()
    path = UPLOADS / digest
    if not path.exists():
        UPLOADS.mkdir(parents=True, exist_ok=True)
        with _whole(path) as part:
            part.write_bytes(data)
    return f"{UPLOAD_PREFIX}{digest}"


def _key(bot_token: str) -> bytes:
    return hashlib.sha256(b"web-chat-file:" + bot_token.encode()).digest()


def _encode(raw: str) -> str:
    return base64.urlsafe_b64encode(raw.encode()).decode().rstrip("=")


def _decode(raw: str) -> str:
    return base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)).decode()


def token_for(bot_token: str, ref: str, kind: str, now: float | None = None) -> str:
    until = (time.time() if now is None else now) + URL_SECONDS
    expires = int(-(-until // URL_STEP) * URL_STEP)
    body = _encode(f"{ref}|{kind}|{expires}")
    signature = hmac.new(_key(bot_token), body.encode(), hashlib.sha256).hexdigest()[:32]
    return f"{body}.{signature}"


def read_token(bot_token: str, token: str, now: float | None = None) -> tuple[str, str]:
    """(ref, kind) of a genuine, unexpired token; Missing otherwise."""
    if not token.isascii():  # no genuine token; compare_digest and encode raise on such text
        raise Missing("bad characters")
    body, _, sent = token.partition(".")
    wanted = hmac.new(_key(bot_token), body.encode(), hashlib.sha256).hexdigest()[:32]
    if not body or not hmac.compare_digest(sent, wanted):
        raise Missing("bad signature")
    try:
        ref, kind, expires = _decode(body).rsplit("|", 2)
        late = (time.time() if now is None else now) > int(expires)
    except ValueError as error:
        raise Missing("bad token") from error
    if late:
        raise Missing("expired")
    return ref, kind


async def local_path(bot: Bot, ref: str) -> Path:
    """Where the file lies on this server, fetched from Telegram the first time."""
    if ref.startswith(UPLOAD_PREFIX):
        path = UPLOADS / ref.removeprefix(UPLOAD_PREFIX)
        if not path.name.isalnum() or not path.is_file():
            raise Missing(ref)
        return path
    path = CACHE / hashlib.sha256(ref.encode()).hexdigest()
    if path.is_file():
        path.touch()
        return path
    CACHE.mkdir(parents=True, exist_ok=True)
    try:
        found = await bot.get_file(ref)
        if not found.file_path:
            raise Missing(ref)
        with _whole(path) as part:
            await bot.download_file(found.file_path, destination=part)
    except (TelegramAPIError, ClientError, OSError) as error:
        logger.info("Web chat file %s not fetched: %s", ref[:24], error)
        raise Missing(ref) from error
    _prune()
    return path


def _prune() -> None:
    files = []
    for path in sorted(CACHE.iterdir(), key=lambda p: p.stat().st_mtime):
        if path.suffix != PART:
            files.append(path)
        elif path.stat().st_mtime < time.time() - PART_SECONDS:
            path.unlink(missing_ok=True)
    for old in files[: max(0, len(files) - CACHE_KEEP)]:
        old.unlink(missing_ok=True)

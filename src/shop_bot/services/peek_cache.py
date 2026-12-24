"""Bounded temporary LRU cache of source archive videos for the owner preview studio.

Videos live in Telegram channels (never stored permanently on disk). When the owner opens a video
in the preview editor, this module temporarily downloads it into `peeks_dir/_cache` (at most
CACHE_MAX_FILES files / CACHE_MAX_BYTES total, CACHE_TTL seconds lifetime), probes its duration,
and builds a compact horizontal JPEG filmstrip for timeline scrubbing. Originals are never altered.
"""

import asyncio
import json
import logging
import shutil
import time
from dataclasses import dataclass
from pathlib import Path

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest

from shop_bot.config import Settings
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services import bot_api, peek_cut, peek_queue

logger = logging.getLogger(__name__)
CACHE_DIR = "_cache"
CACHE_MAX_FILES = 3
CACHE_MAX_BYTES = 250 * 1024 * 1024
CACHE_TTL = 1800
_LOCKS: dict[int, asyncio.Lock] = {}


@dataclass(frozen=True)
class Prepared:
    duration: float | None
    video_path: Path | None
    strip_path: Path | None
    error: str


def cache_root(peeks_dir: Path) -> Path:
    return peeks_dir / CACHE_DIR


def video_file(peeks_dir: Path, link_id: int) -> Path:
    return cache_root(peeks_dir) / f"{link_id}.mp4"


def strip_file(peeks_dir: Path, link_id: int) -> Path:
    return cache_root(peeks_dir) / f"{link_id}.strip.jpg"


def _meta_file(peeks_dir: Path, link_id: int) -> Path:
    return cache_root(peeks_dir) / f"{link_id}.json"


def _lock(link_id: int) -> asyncio.Lock:
    lock = _LOCKS.get(link_id)
    if lock is None:
        lock = _LOCKS[link_id] = asyncio.Lock()
    return lock


def _drop_entry(root: Path, link_id: int) -> None:
    for suffix in (".mp4", ".strip.jpg", ".json", ".mp4.part"):
        (root / f"{link_id}{suffix}").unlink(missing_ok=True)


def prune_cache(peeks_dir: Path, keep: int | None = None, now: float | None = None) -> None:
    """Drops expired cache entries and trims LRU entries past CACHE_MAX_FILES / CACHE_MAX_BYTES."""
    root = cache_root(peeks_dir)
    if not root.is_dir():
        return
    ts = time.time() if now is None else now
    entries: list[tuple[float, int, int]] = []
    for path in root.glob("*.mp4"):
        if not path.stem.isdigit():
            continue
        lid = int(path.stem)
        try:
            st = path.stat()
        except OSError:
            continue
        if lid != keep and ts - st.st_mtime > CACHE_TTL:
            _drop_entry(root, lid)
            continue
        entries.append((st.st_mtime, lid, st.st_size))
    entries.sort(key=lambda item: (item[1] == keep, item[0]), reverse=True)
    total_bytes, kept = 0, 0
    for _, lid, size in entries:
        over = kept >= CACHE_MAX_FILES or (total_bytes + size > CACHE_MAX_BYTES and kept > 0)
        if lid != keep and over:
            _drop_entry(root, lid)
        else:
            kept += 1
            total_bytes += size


def clear_cache(peeks_dir: Path) -> None:
    """Removes the entire temporary source cache (called on server shutdown)."""
    shutil.rmtree(cache_root(peeks_dir), ignore_errors=True)


def _read_duration(peeks_dir: Path, link_id: int) -> float | None:
    meta = _meta_file(peeks_dir, link_id)
    if not meta.is_file():
        return None
    try:
        val = float(json.loads(meta.read_text(encoding="utf-8"))["duration"])
        return val if val > 0 else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def _write_duration(peeks_dir: Path, link_id: int, duration: float) -> None:
    _meta_file(peeks_dir, link_id).write_text(
        json.dumps({"duration": round(duration, 3)}), encoding="utf-8"
    )


async def _download_to(bot: Bot, file_id: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_suffix(".mp4.part")
    try:
        if peek_queue.on_local(bot):
            await bot_api.download(bot, file_id, part)
        else:
            await bot.download(file_id, destination=part, timeout=120)
        part.replace(dest)
    except BaseException:
        part.unlink(missing_ok=True)
        raise


async def _ensure_strip(src: Path, strip_dst: Path, duration: float) -> Path | None:
    if strip_dst.is_file():
        return strip_dst
    try:
        data = await peek_cut.filmstrip(src, duration)
        part = strip_dst.with_suffix(".part")
        part.write_bytes(data)
        part.replace(strip_dst)
        return strip_dst
    except (peek_cut.CutError, OSError) as error:
        logger.warning("Filmstrip failed for %s: %s", src.name, error)
        return None


async def _from_cache(peeks_dir: Path, link_id: int, vpath: Path, spath: Path) -> Prepared:
    vpath.touch(exist_ok=True)
    dur = _read_duration(peeks_dir, link_id)
    if dur is None:
        try:
            dur = await peek_cut.length(vpath)
            _write_duration(peeks_dir, link_id, dur)
        except peek_cut.CutError as err:
            vpath.unlink(missing_ok=True)
            return Prepared(None, None, None, f"Не удалось прочитать видео: {err}")
    strip = await _ensure_strip(vpath, spath, dur)
    prune_cache(peeks_dir, keep=link_id)
    return Prepared(dur, vpath, strip, "")


async def _fetch_and_prepare(
    bot: Bot,
    config: Settings,
    uow: Uow,
    link: VideoLink,
    row: VideoPeek | None,
    vpath: Path,
    spath: Path,
) -> Prepared:
    record = row or await uow.peeks.keep(link.id)
    try:
        source = await peek_queue.resolve_source(bot, config, link, record)
    except TelegramAPIError as err:
        return Prepared(None, None, None, f"Telegram не отдал видео: {err}")
    if source is None:
        return Prepared(
            None, None, None, "В этом посте нет видео для нарезки (или внешняя ссылка)."
        )
    record.file_id, record.size = source.file_id, source.size
    if source.size > peek_queue.limit(bot):
        mb = peek_queue.limit(bot) // (1024 * 1024)
        return Prepared(None, None, None, f"Видео больше лимита загрузки ({mb} МБ).")
    try:
        await _download_to(bot, source.file_id, vpath)
        dur = await peek_cut.length(vpath)
    except TelegramBadRequest as err:
        msg = "Видео слишком большое для Bot API." if "too big" in str(err) else str(err)
        return Prepared(None, None, None, msg)
    except (TelegramAPIError, peek_cut.CutError, OSError, TimeoutError) as err:
        vpath.unlink(missing_ok=True)
        return Prepared(None, None, None, f"Не удалось загрузить видео: {err}")
    _write_duration(config.peeks_dir, link.id, dur)
    strip = await _ensure_strip(vpath, spath, dur)
    prune_cache(config.peeks_dir, keep=link.id)
    return Prepared(dur, vpath, strip, "")


async def prepare_video(
    bot: Bot, config: Settings, uow: Uow, link: VideoLink, row: VideoPeek | None
) -> Prepared:
    """Ensures `link` is cached locally, returning its duration, cached video and strip paths."""
    async with _lock(link.id):
        vpath = video_file(config.peeks_dir, link.id)
        spath = strip_file(config.peeks_dir, link.id)
        if vpath.is_file():
            return await _from_cache(config.peeks_dir, link.id, vpath, spath)
        return await _fetch_and_prepare(bot, config, uow, link, row, vpath, spath)

"""Bounded temporary LRU cache of source archive videos for the owner preview studio.

Videos live in Telegram channels (never stored permanently on disk). When the owner opens a video
in the preview editor, this module temporarily downloads it into `peeks_dir/_cache` (at most
CACHE_MAX_FILES files / CACHE_MAX_BYTES total, dropped CACHE_TTL seconds after the last look:
`PeekJobs.sweep`), probes its duration, and builds a compact horizontal JPEG filmstrip for timeline
scrubbing. Originals are never altered, and preparing a video never creates a `VideoPeek` row so
pending videos stay in `peek_queue`.
"""

import asyncio
import json
import logging
import shutil
import time
import weakref
from collections.abc import Generator
from contextlib import contextmanager, suppress
from dataclasses import dataclass
from pathlib import Path

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest

from shop_bot.config import Settings
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.services import bot_api, peek_cut, peek_queue

logger = logging.getLogger(__name__)
CACHE_DIR = "_cache"
CACHE_MAX_FILES = 3
CACHE_MAX_BYTES = 250 * 1024 * 1024
CACHE_TTL = 1800
_LOCKS: weakref.WeakValueDictionary[int, asyncio.Lock] = weakref.WeakValueDictionary()
_PINS: dict[int, int] = {}
_WORK_SEM: asyncio.Semaphore | None = None


@dataclass(frozen=True)
class Prepared:
    duration: float | None
    video_path: Path | None
    strip_path: Path | None
    error: str
    file_id: str | None = None
    size: int | None = None


def failed(error: str) -> Prepared:
    return Prepared(None, None, None, error)


def work_sem() -> asyncio.Semaphore:
    """Two at a time: the server has one processor."""
    global _WORK_SEM
    if _WORK_SEM is None:
        _WORK_SEM = asyncio.Semaphore(2)
    return _WORK_SEM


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
        lock = asyncio.Lock()
        _LOCKS[link_id] = lock
    return lock


@contextmanager
def pin(link_id: int) -> Generator[None]:
    """Prevents `prune_cache` from evicting `link_id` while it is being cut or read."""
    _PINS[link_id] = _PINS.get(link_id, 0) + 1
    try:
        yield
    finally:
        left = _PINS.get(link_id, 1) - 1
        if left <= 0:
            _PINS.pop(link_id, None)
        else:
            _PINS[link_id] = left


def _is_active(link_id: int, keep: int | None) -> bool:
    if link_id == keep or _PINS.get(link_id, 0) > 0:
        return True
    lock = _LOCKS.get(link_id)
    return lock is not None and lock.locked()


def _drop_entry(root: Path, link_id: int) -> None:
    for suffix in (".mp4", ".strip.jpg", ".strip.part", ".json", ".mp4.part"):
        (root / f"{link_id}{suffix}").unlink(missing_ok=True)


def drop_cached(peeks_dir: Path, link_id: int) -> bool:
    """Removes cached source files for `link_id` unless pinned or locked; True if dropped."""
    if _is_active(link_id, None):
        return False
    _drop_entry(cache_root(peeks_dir), link_id)
    return True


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
        if not _is_active(lid, keep) and ts - st.st_mtime > CACHE_TTL:
            _drop_entry(root, lid)
            continue
        entries.append((st.st_mtime, lid, st.st_size))
    entries.sort(key=lambda item: (_is_active(item[1], keep), item[0]), reverse=True)
    total_bytes, kept = 0, 0
    for _, lid, size in entries:
        over = kept >= CACHE_MAX_FILES or (total_bytes + size > CACHE_MAX_BYTES and kept > 0)
        if not _is_active(lid, keep) and over:
            _drop_entry(root, lid)
        else:
            kept += 1
            total_bytes += size


def clear_cache(peeks_dir: Path) -> None:
    """Removes the entire temporary source cache (when the server starts and when it stops)."""
    shutil.rmtree(cache_root(peeks_dir), ignore_errors=True)


def touch_if_old(path: Path, threshold: float = 60.0) -> None:
    """Refreshes mtime during long streaming sessions without hammering disk on every Range read."""
    with suppress(OSError):
        if time.time() - path.stat().st_mtime >= threshold:
            path.touch(exist_ok=True)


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


def cached(peeks_dir: Path, link_id: int) -> Prepared | None:
    """The video if it lies on the disk whole: nothing is fetched or measured for this answer."""
    video, strip = video_file(peeks_dir, link_id), strip_file(peeks_dir, link_id)
    duration = _read_duration(peeks_dir, link_id) if video.is_file() else None
    if duration is None:
        return None
    video.touch(exist_ok=True)
    return Prepared(duration, video, strip if strip.is_file() else None, "")


async def _from_cache(
    peeks_dir: Path, link_id: int, vpath: Path, spath: Path, row: VideoPeek | None
) -> Prepared:
    vpath.touch(exist_ok=True)
    dur = _read_duration(peeks_dir, link_id)
    if dur is None:
        try:
            async with work_sem():
                dur = await peek_cut.length(vpath)
            _write_duration(peeks_dir, link_id, dur)
        except peek_cut.CutError as err:
            _drop_entry(cache_root(peeks_dir), link_id)
            return failed(f"Не удалось прочитать видео: {err}")
    async with work_sem():
        strip = await _ensure_strip(vpath, spath, dur)
    prune_cache(peeks_dir, keep=link_id)
    return Prepared(dur, vpath, strip, "", row.file_id if row else None, row.size if row else None)


async def _fetch_and_prepare(
    bot: Bot,
    config: Settings,
    link: VideoLink,
    row: VideoPeek | None,
    vpath: Path,
    spath: Path,
) -> Prepared:
    try:
        source = await peek_queue.resolve_source(bot, config, link, row)
    except TelegramAPIError as err:
        return failed(f"Telegram не отдал видео: {err}")
    if source is None:
        return failed("В этом посте нет видео для нарезки (или внешняя ссылка).")
    if source.size > peek_queue.limit(bot):
        mb = peek_queue.limit(bot) // (1024 * 1024)
        return failed(f"Видео больше лимита загрузки ({mb} МБ).")
    try:
        async with work_sem():
            await _download_to(bot, source.file_id, vpath)
            dur = await peek_cut.length(vpath)
            _write_duration(config.peeks_dir, link.id, dur)
            strip = await _ensure_strip(vpath, spath, dur)
    except TelegramBadRequest as err:
        msg = "Видео слишком большое для Bot API." if "too big" in str(err) else str(err)
        return failed(msg)
    except (TelegramAPIError, peek_cut.CutError, OSError, TimeoutError) as err:
        _drop_entry(cache_root(config.peeks_dir), link.id)
        return failed(f"Не удалось загрузить видео: {err}")
    prune_cache(config.peeks_dir, keep=link.id)
    return Prepared(dur, vpath, strip, "", source.file_id, source.size)


async def prepare_video(
    bot: Bot, config: Settings, link: VideoLink, row: VideoPeek | None
) -> Prepared:
    """Ensures `link` is cached locally, returning its duration, cached video and strip paths."""
    lock = _lock(link.id)
    async with lock:
        vpath = video_file(config.peeks_dir, link.id)
        spath = strip_file(config.peeks_dir, link.id)
        if vpath.is_file():
            return await _from_cache(config.peeks_dir, link.id, vpath, spath, row)
        return await _fetch_and_prepare(bot, config, link, row, vpath, spath)

"""Owner preview studio: validation, manual WebP cutting, reset/hide actions, and JSON payload.

Originals stay untouched in Telegram channels. The cut writes a new `.webp` sprite sheet in
`peeks_dir` and marks `VideoPeek.manual = True` so the background queue never overwrites it.
All Telegram/ffmpeg I/O finishes before any DB write so SQLite's write lock is never held.
"""

import math
import secrets
from typing import Any

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_roles import role_of
from shop_bot.services import admin_journal, peek_cache, peek_cut
from shop_bot.services.errors import Notice
from shop_bot.services.games.peek import address, file_of, take_away
from shop_bot.services.peek_cache import (
    Prepared,
    clear_cache,
    pin,
    prepare_video,
    strip_file,
    touch_if_old,
    video_file,
)

__all__ = [
    "Prepared",
    "apply_action",
    "check_blur",
    "check_clips",
    "clear_cache",
    "item_json",
    "pin",
    "prepare_video",
    "save_cut",
    "strip_file",
    "touch_if_old",
    "video_file",
]


def _pair(item: object, bound: float | None) -> tuple[float, float]:
    if not isinstance(item, dict):
        raise Notice("Некорректный формат отрезка.")
    s, e = item.get("start"), item.get("end")
    if (
        isinstance(s, bool)
        or isinstance(e, bool)
        or not isinstance(s, int | float)
        or not isinstance(e, int | float)
    ):
        raise Notice("Границы отрезка должны быть числами.")
    start, end = float(s), float(e)
    if not (math.isfinite(start) and math.isfinite(end)):
        raise Notice("Границы отрезка должны быть конечными числами.")
    start, end = round(start, 2), round(end, 2)
    if start < 0 or end <= start or end - start < peek_cut.MIN_CLIP - 1e-6:
        raise Notice(f"Каждый отрезок — минимум {peek_cut.MIN_CLIP} сек.")
    if bound is not None and end > bound:
        raise Notice("Отрезок выходит за длительность видео.")
    return start, end


def check_clips(raw: object, duration: float | None = None) -> list[tuple[float, float]]:
    """Validates owner-selected [{start, end}, ...] clip intervals."""
    if not isinstance(raw, list) or not 1 <= len(raw) <= peek_cut.MAX_CLIPS:
        raise Notice(f"Нужно от 1 до {peek_cut.MAX_CLIPS} отрезков.")
    bound = (duration + 0.5) if duration is not None else None
    clips = [_pair(item, bound) for item in raw]
    total = sum(end - start for start, end in clips)
    if total < peek_cut.MIN_TOTAL - 1e-6 or total > peek_cut.MAX_TOTAL + 1e-6:
        raise Notice(
            f"Общая длительность — от {peek_cut.MIN_TOTAL} до {int(peek_cut.MAX_TOTAL)} сек."
        )
    return clips


def check_blur(raw: object) -> float:
    if isinstance(raw, bool) or not isinstance(raw, int | float) or not math.isfinite(float(raw)):
        raise Notice("Блюр должен быть числом.")
    value = round(float(raw), 1)
    if not peek_cut.BLUR_MIN <= value <= peek_cut.BLUR_MAX:
        raise Notice(f"Блюр — от {peek_cut.BLUR_MIN:.0f} до {peek_cut.BLUR_MAX:.0f}.")
    return value


def _write_sheet(peeks_dir, data: bytes) -> str:
    token = secrets.token_urlsafe(16)
    peeks_dir.mkdir(parents=True, exist_ok=True)
    part = peeks_dir / f"{token}.part"
    part.write_bytes(data)
    part.replace(file_of(peeks_dir, token))
    return token


async def save_cut(
    uow: Uow,
    bot: Bot,
    config: Settings,
    link: VideoLink,
    raw_clips: object,
    raw_blur: object,
) -> tuple[VideoPeek, Prepared]:
    """Cuts the owner's segments into a new WebP sheet and marks the peek manual."""
    blur = check_blur(raw_blur)
    existing = await uow.peeks.get(link.id)
    with peek_cache.pin(link.id):
        prep = await peek_cache.prepare_video(bot, config, link, existing)
        if prep.video_path is None or prep.duration is None:
            raise Notice(prep.error or "Видео недоступно для нарезки.")
        clips = check_clips(raw_clips, prep.duration)
        try:
            data, total_frames, counts = await peek_cut.cut_clips(prep.video_path, clips, blur)
        except peek_cut.CutError as err:
            raise Notice(f"Не удалось нарезать превью: {err}") from err
    token = _write_sheet(config.peeks_dir, data)
    try:
        row = await uow.peeks.keep(link.id)
        old = row.token
        if prep.file_id:
            row.file_id, row.size = prep.file_id, prep.size
        row.token, row.state, row.error = token, "ready", ""
        row.manual, row.blur, row.frames = True, blur, total_frames
        row.clips = [
            {"start": s, "end": e, "frames": n} for (s, e), n in zip(clips, counts, strict=True)
        ]
        if old and old != token:
            uow.after_commit(lambda: file_of(config.peeks_dir, old).unlink(missing_ok=True))
        secs = sum(e - s for s, e in clips)
        admin_journal.note(
            uow,
            uow.actor,
            "peek_edit",
            f"Видео №{link.id}",
            after=f"ручное: {len(clips)} отр., {secs:.1f} с, блюр {blur:.1f}",
        )
        await uow.flush()
    except BaseException:
        file_of(config.peeks_dir, token).unlink(missing_ok=True)
        raise
    return row, prep


async def apply_action(
    uow: Uow, config: Settings, link: VideoLink, action: str
) -> VideoPeek | None:
    """`off`: hides peek completely; `auto`: drops manual override so background queue recuts."""
    if action == "off":
        await take_away(uow, link.id, config.peeks_dir)
        admin_journal.note(uow, uow.actor, "peek_edit", f"Видео №{link.id}", after="скрыто")
        return await uow.peeks.get(link.id)
    if action == "auto":
        row = await uow.peeks.get(link.id)
        if row is not None:
            old = row.token
            if old:
                uow.after_commit(lambda: file_of(config.peeks_dir, old).unlink(missing_ok=True))
            await uow.peeks.drop(row)
        admin_journal.note(uow, uow.actor, "peek_edit", f"Видео №{link.id}", after="авто")
        return None
    raise Notice("Неизвестное действие.")


def item_json(
    link: VideoLink,
    row: VideoPeek | None,
    prep: Prepared | None = None,
    video_url: str | None = None,
    strip_url: str | None = None,
    peek_url: str | None = None,
) -> dict[str, Any]:
    """Serializes one archive video's preview state for the Mini App peek editor."""
    state = row.state if row else "pending"
    shown_peek = peek_url
    if shown_peek is None and row and row.state == "ready" and row.token:
        shown_peek = address(row.token, row.frames, row.clips)
    return {
        "id": link.id,
        "role": role_of(link),
        "state": state,
        "manual": bool(row.manual) if row else False,
        "duration": round(prep.duration, 3) if prep and prep.duration is not None else None,
        "size": row.size if row else (prep.size if prep else None),
        "video_url": video_url,
        "strip_url": strip_url,
        "peek_url": shown_peek,
        "clips": list(row.clips) if row and row.clips else [],
        "blur": row.blur if row and row.blur is not None else peek_cut.BLUR,
        "frames": row.frames if row and row.frames is not None else (24 if shown_peek else 0),
        "error": (prep.error if prep and prep.error else (row.error if row else "")),
    }

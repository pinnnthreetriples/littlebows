"""Owner preview studio: validation, preparing the source, cutting and hiding, and JSON payload.

Originals stay untouched in Telegram channels. The cut writes a new `.webp` sprite sheet in
`peeks_dir`; the owner's own one marks `VideoPeek.manual = True` so the background queue never
overwrites it. The work with Telegram and ffmpeg runs in the background (services/peek_jobs.py) with
no database connection held: it reads the rows, lets the session go, works, and writes in a new one.
"""

import math
import secrets
from pathlib import Path
from typing import Any, NamedTuple

from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_roles import role_of
from shop_bot.services import admin_journal, peek_cache, peek_cut
from shop_bot.services.errors import Notice
from shop_bot.services.games.peek import address, file_of, take_away

GONE = "Видео не найдено в архиве."
ACTION = "peek_edit"


class Wish(NamedTuple):
    """The owner's own piece: its moments in seconds (`check_clips`) and its blur."""

    clips: list[tuple[float, float]]
    blur: float


class _Piece(NamedTuple):
    sheet: bytes
    frames: int | None  # None: the automatic piece (24 frames of 160 px)
    clips: list[dict[str, Any]] | None
    told: str  # for the journal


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


def _write_sheet(peeks_dir: Path, data: bytes) -> str:
    token = secrets.token_urlsafe(16)
    peeks_dir.mkdir(parents=True, exist_ok=True)
    part = peeks_dir / f"{token}.part"
    part.write_bytes(data)
    part.replace(file_of(peeks_dir, token))
    return token


async def active_link(uow: Uow, link_id: int) -> VideoLink:
    link = await uow.videos.get(link_id)
    if link is None or not link.active:
        raise Notice(GONE)
    return link


async def prepare(
    bot: Bot, maker: async_sessionmaker, config: Settings, link_id: int
) -> peek_cache.Prepared:
    """The video on the disk, its length and its strip; what Telegram told of its file is kept."""
    async with maker() as session:
        uow = Uow(session)
        link, row = await active_link(uow, link_id), await uow.peeks.get(link_id)
    prep = await peek_cache.prepare_video(bot, config, link, row)
    if prep.file_id and row is not None and not row.file_id:
        async with maker() as session:
            uow = Uow(session)
            await uow.peeks.remember_file(link_id, prep.file_id, prep.size)
            await uow.commit()
    return prep


async def _cut(video: Path, duration: float, wish: Wish | None) -> _Piece:
    try:
        async with peek_cache.work_sem():
            if wish is None:
                return _Piece(await peek_cut.cut(video), None, None, "авто")
            clips = check_clips(
                [{"start": start, "end": end} for start, end in wish.clips], duration
            )
            sheet, frames, counts = await peek_cut.cut_clips(video, clips, wish.blur)
    except peek_cut.CutError as err:
        raise Notice(f"Не удалось нарезать превью: {err}") from err
    kept = [{"start": s, "end": e, "frames": n} for (s, e), n in zip(clips, counts, strict=True)]
    secs = sum(end - start for start, end in clips)
    told = f"ручное: {len(clips)} отр., {secs:.1f} с, блюр {wish.blur:.1f}"
    return _Piece(sheet, frames, kept, told)


async def save_piece(
    bot: Bot,
    maker: async_sessionmaker,
    config: Settings,
    admin_id: int,
    link_id: int,
    wish: Wish | None,
) -> None:
    """Cuts the owner's own piece or, without a `wish`, the automatic one again. The piece the
    players see is replaced only once the new one is made."""
    with peek_cache.pin(link_id):
        prep = await prepare(bot, maker, config, link_id)
        if prep.video_path is None or prep.duration is None:
            raise Notice(prep.error or "Видео недоступно для нарезки.")
        piece = await _cut(prep.video_path, prep.duration, wish)
    token = _write_sheet(config.peeks_dir, piece.sheet)
    try:
        async with maker() as session:
            uow = Uow(session)
            await active_link(uow, link_id)  # it may have left the archive meanwhile
            row = await uow.peeks.keep(link_id)
            old = row.token
            row.token, row.state, row.error = token, "ready", ""
            row.manual, row.blur = wish is not None, wish.blur if wish else None
            row.frames, row.clips = piece.frames, piece.clips
            if prep.file_id:
                row.file_id, row.size = prep.file_id, prep.size
            if old:
                uow.after_commit(lambda: file_of(config.peeks_dir, old).unlink(missing_ok=True))
            admin_journal.note(uow, admin_id, ACTION, f"Видео №{link_id}", after=piece.told)
            await uow.commit()
    except BaseException:
        file_of(config.peeks_dir, token).unlink(missing_ok=True)
        raise


async def hide(uow: Uow, config: Settings, link_id: int) -> None:
    """The video gets no piece at all until the owner cuts one."""
    await take_away(uow, link_id, config.peeks_dir)
    admin_journal.note(uow, uow.actor, ACTION, f"Видео №{link_id}", after="скрыто")


def item_json(
    link: VideoLink,
    row: VideoPeek | None,
    prep: peek_cache.Prepared | None = None,
    video_url: str | None = None,
    strip_url: str | None = None,
    peek_url: str | None = None,
    *,
    can_delete: bool = False,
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
        "can_delete": can_delete,
    }

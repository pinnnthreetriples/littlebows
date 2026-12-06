"""A preview video reaches the shop through the bot: the owner presses «Добавить пробник»,
«Заменить видео» or «Обложка» in the Mini App (a wait is set here), then sends or forwards the
file to the bot. The wait lasts WAIT_MINUTES and goes after a file or «Отмена»; a file nobody
waits for is not ours (the other admin handlers get it).

The cover of a new sample is the thumbnail Telegram attaches to the video; replacing the video
keeps the cover the sample has; «Обложка» puts the picture sent instead."""

import json
import time
from dataclasses import dataclass
from typing import Any

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError

from shop_bot.config import Settings
from shop_bot.db.models.samples import TITLE_MAX, Sample
from shop_bot.repos.uow import Uow
from shop_bot.services import auto_translate, sample_files
from shop_bot.services.sample_files import COVER_EXT, COVER_TYPES, MAX_MB, VIDEO_TYPES, TooBig

WAIT_MINUTES = 15
KINDS = ("new", "video", "cover")
PROMPTS = {
    "new": "🎞 Пришлите или перешлите сюда видео для нового пробника.",
    "video": "🎞 Пришлите или перешлите видео: оно заменит видео пробника «{title}».",
    "cover": "🖼 Пришлите картинку: она станет обложкой пробника «{title}».",
}
WAITING = f"Жду {WAIT_MINUTES} минут."
TOO_BIG = f"Видео слишком большое (до {MAX_MB} МБ). Пришлите ролик покороче."
NEED_VIDEO = "Нужно видео. Пришлите ролик или нажмите «Отмена»."
NEED_PICTURE = "Нужна картинка. Пришлите фото или нажмите «Отмена»."
BAD_FORMAT = "Этот формат не подходит: пришлите видео MP4."
GONE = "Пробник уже удалён."
ADDED = "✅ Пробник добавлен как черновик: игроки его не видят, пока вы не включите «Показывать игрокам»."
REPLACED = "✅ Видео пробника заменено."
COVERED = "✅ Обложка пробника заменена."
CANCELLED = "Ожидание файла для пробника отменено."


@dataclass(frozen=True)
class Wait:
    kind: str
    sample_id: int
    until: float


@dataclass(frozen=True)
class Incoming:
    """The file of the admin's message: a video (or a video document) or a picture."""

    is_video: bool
    file_id: str
    size: int | None
    mime: str | None = None
    caption: str = ""
    thumb_id: str | None = None
    thumb_size: int | None = None


@dataclass(frozen=True)
class Sender:
    """Who sent the file and what the bot needs to take it."""

    user_id: int
    bot: Bot
    config: Settings
    maker: Any = None  # the sessionmaker of the background translation


@dataclass(frozen=True)
class Outcome:
    text: str
    sample_id: int | None = None


def _key(user_id: int) -> str:
    return f"sample_wait:{user_id}"


async def set_wait(uow: Uow, user_id: int, kind: str, sample_id: int, now: float) -> None:
    until = now + WAIT_MINUTES * 60
    await uow.settings.set(_key(user_id), json.dumps([kind, sample_id, until]))


async def get_wait(uow: Uow, user_id: int, now: float | None = None) -> Wait | None:
    raw = await uow.settings.get(_key(user_id), fresh=True)
    try:
        kind, sample_id, until = json.loads(raw) if raw else ("", 0, 0)
    except (ValueError, TypeError):
        return None
    moment = time.time() if now is None else now
    return Wait(kind, int(sample_id), float(until)) if kind in KINDS and until > moment else None


async def clear_wait(uow: Uow, user_id: int) -> None:
    await uow.settings.set(_key(user_id), "")


def prompt(kind: str, title: str) -> str:
    return f"{PROMPTS[kind].format(title=title)}\n{WAITING}"


def _refusal(wait: Wait, file: Incoming) -> str | None:
    if wait.kind == "cover":
        return (
            NEED_PICTURE
            if file.is_video or (file.mime or "image/jpeg") not in COVER_TYPES
            else None
        )
    if not file.is_video:
        return NEED_VIDEO
    if (file.mime or "video/mp4") not in VIDEO_TYPES:
        return BAD_FORMAT
    if file.size and file.size > sample_files.MAX_BYTES:
        return TOO_BIG
    return None


async def _cover(bot: Bot, config: Settings, file: Incoming) -> str | None:
    """The video's thumbnail as a cover; a video without one (or a failed download) has none."""
    if not file.thumb_id:
        return None
    name = sample_files.new_name("c", COVER_EXT)
    try:
        await sample_files.download(bot, file.thumb_id, file.thumb_size, config.samples_dir, name)
    except (TooBig, TelegramAPIError, OSError):  # a cover is optional: the tile has a plain fill
        return None
    return name


async def _create(
    uow: Uow, config: Settings, maker, file: Incoming, video: str, cover: str | None
) -> Sample:
    title = file.caption.strip()[:TITLE_MAX].strip() or f"Пробник {await uow.samples.count() + 1}"
    sample = await uow.samples.add(
        Sample(
            position=await uow.samples.next_position(),
            title=title,
            description="",
            titles={},
            texts={},
            video_file_id=file.file_id,
            video_path=video,
            cover_file_id=file.thumb_id if cover else None,
            cover_path=cover,
            visible=False,
        )
    )
    auto_translate.queue(uow, maker, config, "sample_title", sample.id)
    return sample


async def _replace_video(
    uow: Uow, config: Settings, sample: Sample, file: Incoming, video: str, cover: str | None
) -> None:
    old = sample.video_path
    sample.video_file_id, sample.video_path = file.file_id, video
    extra = cover
    if cover and not sample.cover_path:
        sample.cover_file_id, sample.cover_path, extra = file.thumb_id, cover, None
    uow.after_commit(lambda: sample_files.remove(config.samples_dir, old, extra))


async def _put_cover(uow: Uow, bot: Bot, config: Settings, sample: Sample, file: Incoming) -> None:
    name = sample_files.new_name("c", COVER_TYPES[file.mime or "image/jpeg"])
    await sample_files.download(bot, file.file_id, file.size, config.samples_dir, name)
    old = sample.cover_path
    sample.cover_file_id, sample.cover_path = file.file_id, name
    uow.after_commit(lambda: sample_files.remove(config.samples_dir, old))


async def receive(uow: Uow, by: Sender, wait: Wait, file: Incoming) -> Outcome:
    """Takes the file the admin sent while `wait` was set: what the bot answers."""
    refusal = _refusal(wait, file)
    if refusal:
        return Outcome(refusal)
    sample = await uow.samples.get(wait.sample_id) if wait.kind != "new" else None
    if wait.kind != "new" and sample is None:
        await clear_wait(uow, by.user_id)
        return Outcome(GONE)
    try:
        if wait.kind == "cover" and sample is not None:
            await _put_cover(uow, by.bot, by.config, sample, file)
            await clear_wait(uow, by.user_id)
            return Outcome(COVERED, sample.id)
        video = sample_files.new_name("v", VIDEO_TYPES[file.mime or "video/mp4"])
        await sample_files.download(by.bot, file.file_id, file.size, by.config.samples_dir, video)
    except TooBig:
        return Outcome(TOO_BIG)
    cover = await _cover(by.bot, by.config, file)
    await clear_wait(uow, by.user_id)
    if sample is None:
        sample = await _create(uow, by.config, by.maker, file, video, cover)
        return Outcome(ADDED, sample.id)
    await _replace_video(uow, by.config, sample, file, video, cover)
    return Outcome(REPLACED, sample.id)

"""Makes the blurred pieces of the archive's videos, one video at a time, in the background.

Telegram does not let a bot read a channel's history, so the bot gets a channel post's file by
forwarding the post once, silently, into the owner's own chat with the bot and deleting the copy at
once (the owner chose this on 18.12). Through the public Bot API a bot may fetch files up to 20 MB;
through our own Bot API server (services/bot_api.py, BOT_API_URL) up to 2 GB. A bigger video gets no
piece; when the bot comes onto our server, the ones left without a piece for their size are tried
again. The fetched video is deleted as soon as its piece is cut (services/peek_cut.py).
"""

import asyncio
import logging
import secrets
import tempfile
from dataclasses import dataclass
from datetime import timedelta
from pathlib import Path

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_pool import sheets
from shop_bot.services import bot_api
from shop_bot.services.channel_posts import parse_post
from shop_bot.services.games.peek import file_of
from shop_bot.services.lifetime import utc_now
from shop_bot.services.peek_cut import CutError, cut

logger = logging.getLogger(__name__)
LIMIT = 20 * 1024 * 1024  # the biggest file the public Bot API lets a bot download
LOCAL_LIMIT = 2000 * 1024 * 1024  # through our own Bot API server (its own limit is 2 GB)
PAUSE = 15  # seconds between two videos: the server has one processor
IDLE = 600  # seconds to wait when every video has its piece
RETRY = timedelta(hours=1)


def on_local(bot: Bot) -> bool:
    """The bot talks to our own Bot API server (services/bot_api.py)."""
    api = getattr(getattr(bot, "session", None), "api", None)
    return bool(getattr(api, "is_local", False))


def limit(bot: Bot) -> int:
    return LOCAL_LIMIT if on_local(bot) else LIMIT


@dataclass(frozen=True)
class Source:
    file_id: str
    size: int


async def _forwarded(bot: Bot, owner: int, url: str) -> Source | None:
    """The post's file, through a silent forward to the owner deleted at once; None: no video."""
    post = parse_post(url)
    if post is None:
        return None
    copy = await bot.forward_message(owner, post[0], post[1], disable_notification=True)
    try:
        await bot.delete_message(owner, copy.message_id)
    except TelegramAPIError as error:
        logger.warning("Peek: the forwarded copy %s stays: %s", copy.message_id, error)
    media = copy.video or copy.document or copy.animation
    return Source(media.file_id, media.file_size or 0) if media else None


async def resolve_source(
    bot: Bot, config: Settings, link: VideoLink, row: VideoPeek | None
) -> Source | None:
    if row is not None and row.file_id:
        return Source(row.file_id, row.size or 0)
    if link.file_id:
        return Source(link.file_id, (await bot.get_file(link.file_id)).file_size or 0)
    owner = config.main_admin_id
    return await _forwarded(bot, owner, link.url) if owner else None


async def _piece(bot: Bot, config: Settings, source: Source) -> str:
    """Cuts the piece, keeps it under a new random name and returns the name."""
    with tempfile.TemporaryDirectory() as tmp:  # the video is deleted with the folder
        video = Path(tmp) / "video"
        if on_local(bot):  # a file on our server's disk: copied, and its copy there removed
            await bot_api.download(bot, source.file_id, video)
        else:
            await bot.download(source.file_id, destination=video, timeout=120)
        data = await cut(video)
    token = secrets.token_urlsafe(16)
    config.peeks_dir.mkdir(parents=True, exist_ok=True)
    part = config.peeks_dir / f"{token}.part"
    part.write_bytes(data)
    part.replace(config.peeks_dir / f"{token}.webp")
    return token


async def _make(bot: Bot, config: Settings, link: VideoLink, row: VideoPeek) -> str | None:
    row.error = ""
    source = await resolve_source(bot, config, link, row)
    if source is None:
        row.state = "none"
        return None
    row.file_id, row.size = source.file_id, source.size
    if source.size > limit(bot):
        row.state = "big"
        return None
    old = row.token
    try:
        row.token = await _piece(bot, config, source)
    except TelegramBadRequest as error:
        if "too big" not in str(error):
            raise
        row.state = "big"
        return None
    row.state = "ready"
    return old


async def step(bot: Bot, maker: async_sessionmaker, config: Settings) -> bool:
    """Makes the piece of the next video; False when there is none to make."""
    async with maker() as session:
        uow = Uow(session)
        link = await uow.peeks.next_link(utc_now())
        if link is None:
            tokens = await asyncio.to_thread(sheets, config.peeks_dir)
            if await uow.peeks.requeue_missing(tokens, utc_now()):
                await uow.commit()
                return True
            return False
        fresh = await session.get(VideoLink, link.id, populate_existing=True)
        if fresh is None or not fresh.active:
            return True
        row = await uow.peeks.keep(link.id)
        row.state, row.error = "failed", "not finished"
        row.attempts += 1
        row.next_at = utc_now() + RETRY
        await uow.commit()  # no write lock is held while Telegram and ffmpeg work
        old_token: str | None = None
        draft = VideoPeek(
            link_id=link.id, state="failed", token=row.token, file_id=row.file_id, size=row.size
        )
        try:
            old_token = await _make(bot, config, link, draft)
        except (TelegramAPIError, CutError, OSError, TimeoutError) as error:
            logger.warning("Peek of video %s failed: %s", link.id, error)
            draft.state, draft.error = "failed", str(error)[:256]
        new_token = draft.token if draft.token != row.token else None
        updated = await uow.peeks.commit_auto(
            link.id,
            state=draft.state,
            token=draft.token,
            file_id=draft.file_id,
            size=draft.size,
            error=draft.error,
        )
        if not updated:
            if new_token:
                file_of(config.peeks_dir, new_token).unlink(missing_ok=True)
            await uow.rollback()
            return True
        if old_token and old_token != draft.token:
            uow.after_commit(lambda: file_of(config.peeks_dir, old_token).unlink(missing_ok=True))
        await uow.commit()
    return True


async def run_peeks(bot: Bot, maker: async_sessionmaker, config: Settings) -> None:
    if on_local(bot):  # our own server fetches what the public one could not: those are tried again
        async with maker() as session:
            uow = Uow(session)
            again = await uow.peeks.retry_big(utc_now())
            await uow.commit()
        if again:
            logger.info("Peek: %s videos too big for the public Bot API are tried again", again)
    while True:
        try:
            made = await step(bot, maker, config)
        except Exception as error:
            logger.exception("Peek queue failed: %s", error)
            made = False
        await asyncio.sleep(PAUSE if made else IDLE)

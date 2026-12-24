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
from shop_bot.services import bot_api
from shop_bot.services.channel_posts import parse_post
from shop_bot.services.games.peek import file_of, take_away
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
    bot: Bot, config: Settings, link: VideoLink, row: VideoPeek
) -> Source | None:
    if row.file_id:
        return Source(row.file_id, row.size or 0)
    if link.file_id:
        return Source(link.file_id, (await bot.get_file(link.file_id)).file_size or 0)
    owner = config.main_admin_id
    return await _forwarded(bot, owner, link.url) if owner else None


_source = resolve_source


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


async def _make(bot: Bot, config: Settings, link: VideoLink, row: VideoPeek) -> None:
    row.error = ""  # an error is written only when this fails
    source = await _source(bot, config, link, row)
    if source is None:
        row.state = "none"
        return
    row.file_id, row.size = source.file_id, source.size
    if source.size > limit(bot):
        row.state = "big"
        return
    old = row.token  # a piece cut again: the old picture goes once the new one is there
    try:
        row.token = await _piece(bot, config, source)
    except TelegramBadRequest as error:
        if "too big" not in str(error):
            raise
        row.state = "big"  # Telegram did not say the size, and it is over the limit
        return
    if old:
        file_of(config.peeks_dir, old).unlink(missing_ok=True)
    row.state = "ready"


async def step(bot: Bot, maker: async_sessionmaker, config: Settings) -> bool:
    """Makes the piece of the next video; False when there is none to make."""
    async with maker() as session:
        uow = Uow(session)
        link = await uow.peeks.next_link(utc_now())
        if link is None:
            return False
        row = await uow.peeks.keep(link.id)
        # Counted as a failure until it is done: a restart in the middle tries it again later.
        row.state, row.error = "failed", "not finished"
        row.attempts += 1
        row.next_at = utc_now() + RETRY
        await uow.commit()  # no write lock is held while Telegram and ffmpeg work
        try:
            await _make(bot, config, link, row)
        except (TelegramAPIError, CutError, OSError, TimeoutError) as error:
            logger.warning("Peek of video %s failed: %s", link.id, error)
            row.state, row.error = "failed", str(error)[:256]
        if await uow.peeks.state_now(link.id) == "off":  # taken away by the owner meanwhile
            await take_away(uow, link.id, config.peeks_dir)
        elif await uow.peeks.is_manual_now(link.id):  # owner saved a manual cut meanwhile
            if row.token:
                file_of(config.peeks_dir, row.token).unlink(missing_ok=True)
            await uow.rollback()
            return True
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

"""An admin looks at one video of the archive: a link in the statistics (a deep link to the bot,
`?start=vid_589`) brings that video to the admin's chat. The payload names the archive video
(the number shown everywhere, «№589»); only admins are served (handlers/admin/video_link.py)."""

import logging
import re

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import LinkPreviewOptions

from shop_bot.db.models.videos import VideoLink
from shop_bot.services.archive_video import send_source
from shop_bot.services.channel_posts import parse_post
from shop_bot.services.errors import Notice

logger = logging.getLogger(__name__)
PREFIX = "vid_"
# A start payload is at most 64 characters of [A-Za-z0-9_-]; the id must fit an SQLite INTEGER.
PAYLOAD = re.compile(rf"{PREFIX}([1-9][0-9]{{0,18}})")
MAX_ID = 2**63 - 1


def payload_of(link_id: int) -> str:
    return f"{PREFIX}{link_id}"


def link_id_of(args: str | None) -> int | None:
    """The video a start payload names; None for any other payload (a referral tag, junk)."""
    found = PAYLOAD.fullmatch(args or "")
    link_id = int(found.group(1)) if found else 0
    return link_id if 0 < link_id <= MAX_ID else None


def caption_of(link_id: int) -> str:
    return f"🎬 Видео №{link_id}"


async def peek(bot: Bot, chat_id: int, link: VideoLink) -> bool:
    """Sends the video to `chat_id`; False when it cannot be (the post is gone, no rights...)."""
    caption = caption_of(link.id)
    try:
        if link.file_id or parse_post(link.url):
            await send_source(
                bot,
                chat_id,
                file_id=link.file_id,
                media_kind=link.media_kind,
                url=link.url,
                caption=caption,
                protect_content=False,
            )
        else:  # an external link (a file host): the link itself is all there is
            await bot.send_message(
                chat_id,
                f"{caption}\n{link.url}",
                parse_mode=None,
                link_preview_options=LinkPreviewOptions(is_disabled=True),
            )
    except (Notice, TelegramAPIError, TimeoutError, OSError) as error:
        logger.warning("Admin could not open video %s: %s", link.id, error)
        return False
    return True

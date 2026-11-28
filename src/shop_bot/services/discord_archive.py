"""The private Discord channel the videos come from: its settings, its jump links, what counts
as a video. Pure helpers, so Telegram code can recognise a Discord source without discord.py."""

import re
from dataclasses import dataclass

from shop_bot.services.channel_posts import VIDEO_SUFFIXES

GUILD_KEY = "discord_archive_guild_id"
CHANNEL_KEY = "discord_archive_channel_id"

JUMP = re.compile(r"^https://discord\.com/channels/(\d+)/(\d+)/(\d+)$")


@dataclass(frozen=True)
class DiscordVideo:
    guild_id: int
    channel_id: int
    message_id: int
    filename: str
    size: int


def jump_url(guild_id: int, channel_id: int, message_id: int) -> str:
    return f"https://discord.com/channels/{guild_id}/{channel_id}/{message_id}"


def parse_jump(url: str) -> tuple[int, int, int] | None:
    """(guild, channel, message) of a message link, None for anything else."""
    found = JUMP.match(url.strip())
    return (int(found[1]), int(found[2]), int(found[3])) if found else None


def is_video(content_type: str | None, filename: str) -> bool:
    if (content_type or "").lower().startswith("video/"):
        return True
    return any(filename.lower().endswith(suffix) for suffix in VIDEO_SUFFIXES)

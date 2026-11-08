"""Parsing and formatting of Telegram channel post links for video storage and delivery."""

import re

from aiogram.types import Message

CHANNEL_KEY = "video_channel_id"

TG_PRIVATE_POST = re.compile(r"^https?://t\.me/c/(\d+)/(\d+)/?$")
TG_PUBLIC_POST = re.compile(r"^https?://t\.me/([a-zA-Z0-9_]{4,})/(\d+)/?$")

RESERVED_NAMES = frozenset(
    {"c", "addlist", "joinchat", "share", "s", "proxy", "socks", "bg", "invoice", "login"}
)

RANGE_PATTERN = re.compile(
    r"(https?://t\.me/(?:c/\d+|[a-zA-Z0-9_]{4,})/?)[\s:]*(\d+)\s*(?:-|до|\.\.)\s*(\d+)",
    re.IGNORECASE,
)
MAX_RANGE_COUNT = 1000

VIDEO_SUFFIXES = frozenset(
    {".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v", ".wmv", ".flv", ".mpg", ".mpeg", ".3gp"}
)

TG_POST_PREFIX = "https://t.me/c"


def make_channel_post_url(chat_num: str, message_id: int) -> str:
    return f"{TG_POST_PREFIX}/{chat_num}/{message_id}"


def parse_post(url: str) -> tuple[int | str, int] | None:
    """Parses a Telegram channel post URL into (chat_id, message_id).

    Returns:
        (-1001234567890, 42) for private channel https://t.me/c/1234567890/42
        ('@channel_name', 42) for public channel https://t.me/channel_name/42
        None if not a Telegram channel post.
    """
    clean = url.strip()
    match_private = TG_PRIVATE_POST.match(clean)
    if match_private:
        channel_id, msg_id = match_private.groups()
        return int(f"-100{channel_id}"), int(msg_id)
    match_public = TG_PUBLIC_POST.match(clean)
    if match_public:
        name, msg_id = match_public.groups()
        if name.lower() not in RESERVED_NAMES:
            return f"@{name}", int(msg_id)
    return None


def is_channel_post(url: str) -> bool:
    return parse_post(url) is not None


def extract_ranges(text: str) -> tuple[list[str], str]:
    """Expands range specifications and returns (urls, remaining_text_without_ranges)."""
    expanded: list[str] = []

    def _replace(match: re.Match[str]) -> str:
        base = match.group(1).rstrip("/") + "/"
        start = int(match.group(2))
        end = int(match.group(3))
        if 1 <= start <= end and (end - start + 1) <= MAX_RANGE_COUNT:
            for i in range(start, end + 1):
                expanded.append(f"{base}{i}")
            return " "
        return match.group(0)

    remaining = RANGE_PATTERN.sub(_replace, text)
    return expanded, remaining


def expand_ranges(text: str) -> list[str]:
    """Expands range specifications like `https://t.me/c/123/ 1-50` into full URLs."""
    urls, _ = extract_ranges(text)
    return urls


def is_channel_video(message: Message) -> bool:
    """True when the message holds a playable video or a video file document."""
    if message.video is not None:
        return True
    if message.document is not None:
        name = (message.document.file_name or "").lower()
        mime = (message.document.mime_type or "").lower()
        if mime.startswith("video/"):
            return True
        return any(name.endswith(ext) for ext in VIDEO_SUFFIXES)
    return False

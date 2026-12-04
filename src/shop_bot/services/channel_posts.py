"""Parsing and formatting of Telegram channel post links for video storage and delivery."""

import re
from dataclasses import dataclass
from urllib.parse import urlsplit

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import Message

from shop_bot.services.entities import dump_entities
from shop_bot.services.errors import Notice

CHANNEL_KEY = "video_channel_id"
PREMIUM_CHANNEL = "video_premium_channel"


@dataclass(frozen=True)
class ChannelVideo:
    chat_id: int
    message_id: int
    username: str | None
    file_id: str
    unique_id: str
    kind: str
    caption: str = ""
    caption_entities: tuple[dict, ...] = ()


TG_PRIVATE_POST = re.compile(r"^https?://t\.me/c/(\d+)/(\d+)/?$", re.IGNORECASE)
TG_PUBLIC_POST = re.compile(r"^https?://t\.me/([a-zA-Z0-9_]{4,})/(\d+)/?$", re.IGNORECASE)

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


def is_telegram_url(url: str) -> bool:
    """Recognize Telegram addresses even when they are not supported video post URLs."""
    try:
        parsed = urlsplit(url.strip())
        host = (parsed.hostname or "").lower().rstrip(".").removeprefix("www.")
    except ValueError:
        return False
    domains = ("t.me", "telegram.me", "telegram.dog")
    return parsed.scheme.lower() == "tg" or any(
        host == domain or host.endswith(f".{domain}") for domain in domains
    )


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


def channel_video(
    message: Message, chat_id: int, message_id: int, username: str | None
) -> ChannelVideo | None:
    """The video of a channel post, or of a forward of one, with the caption it was posted with."""
    media = message.video or message.document
    if media is None or not is_channel_video(message):
        return None
    return ChannelVideo(
        chat_id,
        message_id,
        username,
        media.file_id,
        media.file_unique_id,
        "video" if message.video else "document",
        getattr(message, "caption", None) or "",
        tuple(dump_entities(getattr(message, "caption_entities", None))),
    )


async def resolve_channel_urls(
    bot: Bot, urls: list[str], *, allow_unsupported: bool = False
) -> list[str]:
    channels: dict[str, int] = {}
    result = []
    for url in urls:
        parsed = parse_post(url)
        if parsed is None:
            if is_telegram_url(url) and not allow_unsupported:
                raise Notice("Нужна ссылка на отдельный пост с видео, а не на Telegram-канал.")
            result.append(url)
            continue
        chat_id, message_id = parsed
        if isinstance(chat_id, str):
            if chat_id not in channels:
                try:
                    chat = await bot.get_chat(chat_id)
                except TelegramAPIError as error:
                    raise Notice(
                        "Не удалось проверить канал. Проверьте права бота и повторите импорт."
                    ) from error
                if chat.type != "channel":
                    raise Notice("Ссылка должна вести на пост канала.")
                channels[chat_id] = chat.id
            chat_id = channels[chat_id]
        result.append(make_channel_post_url(str(chat_id).removeprefix("-100"), message_id))
    return result

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from telethon import types

if TYPE_CHECKING:
    from shop_bot.services.copier.filter import DeletionFilter

_OPTIONAL_ENTITIES = tuple(
    entity for entity in (getattr(types, "MessageEntityFormattedDate", None),) if entity is not None
)

ALLOWED_ENTITIES: tuple[type, ...] = (
    types.MessageEntityBold,
    types.MessageEntityItalic,
    types.MessageEntityUnderline,
    types.MessageEntityStrike,
    types.MessageEntityCode,
    types.MessageEntityPre,
    types.MessageEntitySpoiler,
    types.MessageEntityBlockquote,
    types.MessageEntityTextUrl,
    types.MessageEntityUrl,
    types.MessageEntityMention,
    types.MessageEntityHashtag,
    types.MessageEntityCashtag,
    types.MessageEntityBotCommand,
    types.MessageEntityEmail,
    types.MessageEntityPhone,
    types.MessageEntityCustomEmoji,
) + _OPTIONAL_ENTITIES

SAFE_DOCUMENT_ATTRIBUTES: tuple[type, ...] = (
    types.DocumentAttributeFilename,
    types.DocumentAttributeVideo,
    types.DocumentAttributeAudio,
    types.DocumentAttributeSticker,
    types.DocumentAttributeImageSize,
    types.DocumentAttributeAnimated,
)

ALBUM_KINDS = {"photo", "video"}
MEDIA_KINDS = {"photo", "video", "video_note", "voice", "audio", "sticker", "gif", "document"}
PLAIN_MEDIA_KINDS = {"location", "venue", "contact"}
CUSTOM_EMOJI = types.MessageEntityCustomEmoji


class FloodSafetyAbortError(RuntimeError):
    """Raised when Telegram flood limits or safety thresholds are triggered."""


@dataclass(frozen=True)
class SafetyPreset:
    name: str
    label: str
    delay_min: float
    delay_max: float
    album_delay_min: float
    album_delay_max: float
    batch_size: int
    batch_pause_min: float
    batch_pause_max: float
    max_flood_wait: int = 180
    max_consecutive_floods: int = 3


SAFETY_PRESETS: dict[str, SafetyPreset] = {
    "safe": SafetyPreset(
        name="safe",
        label="🛡 Безопасный (3-6с)",
        delay_min=3.0,
        delay_max=6.0,
        album_delay_min=4.0,
        album_delay_max=8.0,
        batch_size=15,
        batch_pause_min=12.0,
        batch_pause_max=20.0,
        max_flood_wait=180,
        max_consecutive_floods=3,
    ),
    "fast": SafetyPreset(
        name="fast",
        label="⚡ Быстрый (1.5-3с)",
        delay_min=1.5,
        delay_max=3.0,
        album_delay_min=2.0,
        album_delay_max=4.0,
        batch_size=25,
        batch_pause_min=8.0,
        batch_pause_max=14.0,
        max_flood_wait=120,
        max_consecutive_floods=3,
    ),
    "paranoid": SafetyPreset(
        name="paranoid",
        label="🐢 Сверхзащита (6-12с)",
        delay_min=6.0,
        delay_max=12.0,
        album_delay_min=8.0,
        album_delay_max=15.0,
        batch_size=10,
        batch_pause_min=25.0,
        batch_pause_max=45.0,
        max_flood_wait=180,
        max_consecutive_floods=2,
    ),
}


@dataclass
class CopierConfig:
    source: Any
    target: Any
    media: str = "all"  # all, photo, text
    limit: int | None = None
    preset: str = "safe"
    clear_mode: str = "none"  # "none", "all", "selective"
    deletion_filter: DeletionFilter | None = None
    clear_target: bool = False
    delay_min: float | None = None
    delay_max: float | None = None
    album_delay_min: float | None = None
    album_delay_max: float | None = None
    batch_size: int | None = None
    batch_pause_min: float | None = None
    batch_pause_max: float | None = None
    max_flood_wait: int | None = None
    max_consecutive_floods: int | None = None
    max_file_mb: float = 1500.0
    resume_after_id: int | None = None
    delete_before_id: int | None = None

    def __post_init__(self) -> None:
        if self.clear_mode == "none" and self.clear_target:
            self.clear_mode = "all"
        elif self.clear_mode in ("all", "selective"):
            self.clear_target = True
        p = SAFETY_PRESETS.get(self.preset, SAFETY_PRESETS["safe"])
        self.delay_min = p.delay_min if self.delay_min is None else self.delay_min
        self.delay_max = p.delay_max if self.delay_max is None else self.delay_max
        self.album_delay_min = (
            p.album_delay_min if self.album_delay_min is None else self.album_delay_min
        )
        self.album_delay_max = (
            p.album_delay_max if self.album_delay_max is None else self.album_delay_max
        )
        self.batch_size = p.batch_size if self.batch_size is None else self.batch_size
        self.batch_pause_min = (
            p.batch_pause_min if self.batch_pause_min is None else self.batch_pause_min
        )
        self.batch_pause_max = (
            p.batch_pause_max if self.batch_pause_max is None else self.batch_pause_max
        )
        self.max_flood_wait = (
            p.max_flood_wait if self.max_flood_wait is None else self.max_flood_wait
        )
        self.max_consecutive_floods = (
            p.max_consecutive_floods
            if self.max_consecutive_floods is None
            else self.max_consecutive_floods
        )

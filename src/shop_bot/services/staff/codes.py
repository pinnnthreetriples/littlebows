"""Normalization, reserved-prefix protection, and multi-channel URL builders for staff links."""

import re

from shop_bot.services.errors import Notice

CODE_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,31}$")
RESERVED_EXACT = frozenset({"web", "webapp", "play", "videos", "start", "help", "admin", "staff"})
RESERVED_PREFIXES = ("web_", "play_", "videos_", "support_", "archive_", "vid_", "ref_")


def clean_code(raw: str) -> str:
    """Normalizes a candidate code; empty string if syntactically invalid or reserved."""
    code = raw.strip().lower()
    if not CODE_RE.fullmatch(code):
        return ""
    if code in RESERVED_EXACT or code.startswith(RESERVED_PREFIXES):
        return ""
    return code


def validate_code(raw: str) -> str:
    """Validates an admin-entered link code or raises a human-readable Notice."""
    code = raw.strip().lower()
    if not CODE_RE.fullmatch(code):
        raise Notice(
            "Код ссылки: 2–32 символа (латиница, цифры, _ или -), начинается с буквы или цифры."
        )
    if code in RESERVED_EXACT or code.startswith(RESERVED_PREFIXES):
        raise Notice(f"Код «{code}» занят служебным префиксом бота. Выберите другой.")
    return code


def is_internal_payload(raw: str) -> bool:
    """True for payloads reserved for bot internals that must never pollute `users.source`."""
    low = raw.strip().lower()
    return low in RESERVED_EXACT or low.startswith(RESERVED_PREFIXES)


def bot_link(bot_username: str, code: str) -> str:
    return f"https://t.me/{bot_username}?start={code}" if bot_username else f"?start={code}"


def site_link(webapp_url: str, code: str) -> str:
    base = webapp_url.rstrip("/")
    return f"{base}/w/?ref={code}" if base else ""


def miniapp_link(bot_username: str, code: str) -> str:
    return f"https://t.me/{bot_username}?startapp={code}" if bot_username else ""

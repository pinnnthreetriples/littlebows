"""Shared constants, status types, and helpers for the MTProto channel deleter."""

import asyncio
import binascii
import json
import re
import struct
from collections.abc import Coroutine
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, NamedTuple

from telethon.errors import (
    AuthKeyDuplicatedError,
    AuthKeyInvalidError,
    AuthKeyUnregisteredError,
    ChannelBannedError,
    ChannelIdInvalidError,
    ChannelInvalidError,
    ChannelPrivateError,
    ChatAdminRequiredError,
    MessageDeleteForbiddenError,
    SessionExpiredError,
    SessionRevokedError,
    UserBannedInChannelError,
    UserDeactivatedBanError,
    UserDeactivatedError,
)

from shop_bot.services.errors import Notice

SESSION_KEY = "deleter_session"
ACCOUNT_KEY = "deleter_account"
DELETE_TIMEOUT = 8.0  # stays under the Mini App's 10 s fetch abort timeout
DISCONNECT_TIMEOUT = 2.0

NOT_CONFIGURED = "Аккаунт для удаления из канала не настроен."
API_MISSING = "Не заданы TG_API_ID / TG_API_HASH в .env."
BAD_SESSION = "Сессия Telegram для удаления недействительна. Авторизуй аккаунт заново."
DECRYPT_FAILED = (
    "Не удалось расшифровать сохранённую сессию (возможно, сменился ключ). Подключи аккаунт заново."
)
LOAD_FAILED = (
    "Не удалось загрузить сохранённую сессию из БД при запуске. "
    "Перезапусти бота или подключи аккаунт заново."
)
NO_CHANNEL_CFG = "Основной канал видео не настроен."
NO_CHANNEL = (
    "Аккаунт для удаления не состоит в основном канале. "
    "Добавь его админом с правом удалять сообщения."
)
NO_RIGHTS = (
    "У аккаунта нет прав на удаление сообщений в канале. Включи ему право «Удаление сообщений»."
)
NO_ACCESS = "У аккаунта нет доступа к каналу. Добавь его администратором."
RIGHTS_OK = "Аккаунт подключён и может удалять сообщения в основном канале."
TRY_LATER = "Не удалось удалить пост в Telegram. Попробуй чуть позже."
CHECK_FAILED = "Не удалось проверить права в Telegram. Попробуй чуть позже."

BAD_SESSION_ERRORS = (
    AuthKeyDuplicatedError,
    AuthKeyInvalidError,
    AuthKeyUnregisteredError,
    SessionExpiredError,
    SessionRevokedError,
    UserDeactivatedBanError,
    UserDeactivatedError,
)
NO_RIGHTS_ERRORS = (ChatAdminRequiredError, MessageDeleteForbiddenError)
NO_ACCESS_ERRORS = (
    ChannelBannedError,
    ChannelIdInvalidError,
    ChannelInvalidError,
    ChannelPrivateError,
    UserBannedInChannelError,
)
BAD_STRING_SESSION_ERRORS = (ValueError, struct.error, binascii.Error)
PUBLIC_ACCOUNT_KEYS = (
    "tg_user_id",
    "username",
    "name",
    "phone_mask",
    "connected_at",
    "last_error",
)
PHONE_RE = re.compile(r"\+[0-9]{7,15}")
CODE_RE = re.compile(r"[0-9]{4,10}")


class RightsStatus(NamedTuple):
    """Result of checking whether the deleter account can delete posts in the main channel."""

    ok: bool
    code: str
    message: str

    def to_dict(self) -> dict[str, Any]:
        return {"ok": self.ok, "code": self.code, "message": self.message}


def parse_channel_ref(raw: str | None) -> int | str | None:
    """Converts stored `video_channel_id` text into an int peer id or `@username`."""
    text = (raw or "").strip()
    if not text:
        return None
    if text.startswith("@"):
        return text
    stripped = text.removeprefix("-100")
    if stripped.isascii() and stripped.isdigit():
        return int(f"-100{stripped}")
    return text


def load_account_dict(raw: str) -> dict[str, Any] | None:
    """Parses the `deleter_account` JSON setting; returns None when absent or corrupt."""
    if not raw:
        return None
    try:
        parsed = json.loads(raw)
    except ValueError:
        return None
    return parsed if isinstance(parsed, dict) else None


def public_account(stored: dict[str, Any] | None) -> dict[str, Any] | None:
    """Returns only the public account fields defined in the API contract."""
    if stored is None:
        return None
    return {
        key: (0 if key == "tg_user_id" else "") if stored.get(key) is None else stored[key]
        for key in PUBLIC_ACCOUNT_KEYS
    }


def flood_msg(seconds: int) -> str:
    return f"Telegram ограничил частоту запросов: подожди {seconds} сек."


def notice_to_status(text: str) -> RightsStatus:
    if text == BAD_SESSION:
        return RightsStatus(False, "bad_session", text)
    if text == NO_CHANNEL:
        return RightsStatus(False, "not_in_channel", text)
    return RightsStatus(False, "error", text)


def normalize_phone(raw: str) -> str:
    """Strips formatting characters and validates E.164-like `+` + 7..15 ASCII digits."""
    cleaned = re.sub(r"[\s().-]", "", raw)
    if not PHONE_RE.fullmatch(cleaned):
        raise Notice("Введи номер в международном формате, например +79991234567.")
    return cleaned


def mask_phone(phone: str) -> str:
    """Masks the middle digits of a normalized phone number (e.g. `+7 •••• 1234`)."""
    if len(phone) >= 8:
        return f"{phone[:2]} •••• {phone[-4:]}"
    if len(phone) >= 6:
        return f"{phone[:2]} •••• {phone[-2:]}"
    return "••••"


def normalize_code(raw: str) -> str:
    cleaned = re.sub(r"[\s-]", "", raw)
    if not CODE_RE.fullmatch(cleaned):
        raise Notice("Введи цифровой код подтверждения из Telegram.")
    return cleaned


def iso_now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def account_name(me: Any) -> str:
    parts = (getattr(me, "first_name", "") or "", getattr(me, "last_name", "") or "")
    return " ".join(part for part in parts if part).strip()


async def run_shielded[T](coro: Coroutine[Any, Any, T]) -> T:
    """Runs `coro` to completion even if the caller's task is cancelled repeatedly."""
    task = asyncio.create_task(coro)
    cancelled: asyncio.CancelledError | None = None
    while not task.done():
        try:
            await asyncio.shield(task)
        except asyncio.CancelledError as err:
            cancelled = err
    result = task.result()
    if cancelled is not None:
        raise cancelled
    return result


async def disconnect_quiet(client: Any) -> None:
    if client is not None:
        with suppress(Exception):
            await asyncio.wait_for(client.disconnect(), timeout=DISCONNECT_TIMEOUT)


async def logout_and_disconnect(client: Any) -> None:
    """Best-effort Telegram `log_out()` followed by `disconnect()`."""
    if client is None:
        return
    try:
        with suppress(Exception):
            await asyncio.wait_for(client.log_out(), timeout=4.0)
    finally:
        await disconnect_quiet(client)


@dataclass
class PendingAuth:
    admin_id: int
    client: Any
    phone: str
    phone_mask: str
    phone_code_hash: str
    step: str
    expires_at: float
    attempts: int = 0

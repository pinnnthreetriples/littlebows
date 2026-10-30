from __future__ import annotations

import re
from typing import Any

from telethon import TelegramClient, functions, types
from telethon.errors import (
    InviteHashExpiredError,
    InviteHashInvalidError,
    InviteRequestSentError,
    UserAlreadyParticipantError,
)

INVITE_RE = re.compile(r"^(?:https?://)?(?:(?:t|telegram)\.me/)?(?:\+|joinchat/)([\w-]+)", re.I)
USERNAME_RE = re.compile(r"^@?[A-Za-z][A-Za-z0-9_]{3,31}$")


def clean_peer_url(raw: str) -> str:
    for prefix in ("https://", "http://"):
        if raw.lower().startswith(prefix):
            raw = raw[len(prefix) :]
            break
    for prefix in ("t.me/", "telegram.me/"):
        if raw.lower().startswith(prefix):
            raw = raw[len(prefix) :]
            break
    return raw.split("?", 1)[0].rstrip("/")


def parse_peer(value: str) -> str | int:
    raw = value.strip()
    if not raw:
        raise ValueError("Пустой адрес канала")
    raw = clean_peer_url(raw)
    if raw.startswith("c/"):
        parts = raw.split("/")
        if len(parts) >= 2 and parts[1].isdigit():
            return int("-100" + parts[1])
        raise ValueError(f"Некорректная ссылка на закрытый канал: {value}")
    if raw.startswith(("+", "joinchat/")):
        return f"https://t.me/{raw}" if not raw.startswith("http") else raw
    if raw.lstrip("-").isdigit():
        return int(raw)
    name = raw if raw.startswith("@") else raw.split("/", 1)[0]
    if not USERNAME_RE.match(name):
        raise ValueError("это не похоже на @username, ссылку или ID канала")
    return name


def invite_hash(peer: Any) -> str | None:
    match = INVITE_RE.match(peer) if isinstance(peer, str) else None
    return match.group(1) if match else None


async def join_by_invite(client: TelegramClient, link_hash: str) -> Any:
    try:
        info = await client(functions.messages.CheckChatInviteRequest(link_hash))
    except (InviteHashExpiredError, InviteHashInvalidError) as exc:
        raise ValueError("Инвайт-ссылка недействительна или истекла.") from exc
    if isinstance(info, types.ChatInviteAlready):
        return info.chat
    try:
        updates = await client(functions.messages.ImportChatInviteRequest(link_hash))
    except InviteRequestSentError as exc:
        raise ValueError(
            "Заявка на вступление отправлена, но её должен одобрить администратор канала. "
            "Дождитесь одобрения и запустите копирование снова."
        ) from exc
    except UserAlreadyParticipantError as exc:
        title = getattr(info, "title", None)
        async for dialog in client.iter_dialogs():
            if title and dialog.name == title:
                return dialog.entity
        raise ValueError(
            "Аккаунт уже состоит в канале, но найти его не удалось. Укажите ссылку @username."
        ) from exc
    except (InviteHashExpiredError, InviteHashInvalidError) as exc:
        raise ValueError("Инвайт-ссылка недействительна или истекла.") from exc
    return updates.chats[0]

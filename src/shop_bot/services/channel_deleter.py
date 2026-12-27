"""MTProto channel post deleter backed by a dedicated technical user account (Telethon).

Telegram Bot API forbids deleting messages older than 48 hours even for channel administrators.
With `TG_API_ID`, `TG_API_HASH`, and `TG_USER_SESSION` set in `.env`, this service uses MTProto
(`channels.DeleteMessages`) to remove posts of any age from the main video channel.
"""

import asyncio
import binascii
import logging
import struct
from collections import defaultdict
from collections.abc import Callable, Sequence
from contextlib import suppress
from typing import Any

from telethon import TelegramClient
from telethon.errors import (
    AuthKeyDuplicatedError,
    AuthKeyInvalidError,
    AuthKeyUnregisteredError,
    ChannelBannedError,
    ChannelIdInvalidError,
    ChannelInvalidError,
    ChannelPrivateError,
    ChatAdminRequiredError,
    FloodWaitError,
    MessageDeleteForbiddenError,
    RPCError,
    SessionExpiredError,
    SessionRevokedError,
    UserBannedInChannelError,
    UserDeactivatedBanError,
    UserDeactivatedError,
)
from telethon.sessions import StringSession

from shop_bot.config import Settings
from shop_bot.services.errors import Notice

logger = logging.getLogger(__name__)
DELETE_TIMEOUT = 8.0  # stays under the Mini App's 10 s fetch abort timeout
NOT_CONFIGURED = "Аккаунт для удаления из канала не настроен (TG_USER_SESSION в .env)."
BAD_SESSION = "Сессия Telegram для удаления недействительна. Авторизуй аккаунт заново."
NO_CHANNEL = (
    "Аккаунт для удаления не состоит в основном канале. "
    "Добавь его админом с правом удалять сообщения."
)
NO_RIGHTS = (
    "У аккаунта нет прав на удаление сообщений в канале. Включи ему право «Удаление сообщений»."
)
NO_ACCESS = "У аккаунта нет доступа к каналу. Добавь его администратором."
TRY_LATER = "Не удалось удалить пост в Telegram. Попробуй чуть позже."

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
DISCONNECT_TIMEOUT = 2.0


def _default_client(session_str: str, api_id: int, api_hash: str) -> Any:
    return TelegramClient(
        StringSession(session_str),
        api_id,
        api_hash,
        receive_updates=False,
        connection_retries=2,
        request_retries=1,
    )


def _group_posts(posts: Sequence[tuple[int | str, int]]) -> dict[int | str, list[int]]:
    grouped: dict[int | str, list[int]] = defaultdict(list)
    for chat_ref, msg_id in posts:
        if msg_id not in grouped[chat_ref]:
            grouped[chat_ref].append(msg_id)
    return grouped


def _affected(result: Any) -> int:
    if isinstance(result, list):
        return sum(int(getattr(item, "pts_count", 0) or 0) for item in result)
    return int(getattr(result, "pts_count", 0) or 0)


async def _resolve_entity(client: Any, chat_ref: int | str) -> Any:
    try:
        return await client.get_input_entity(chat_ref)
    except ValueError:
        await client.get_dialogs()
    try:
        return await client.get_input_entity(chat_ref)
    except ValueError as err:
        raise Notice(NO_CHANNEL) from err


class ChannelDeleter:
    """Lazy, serialized MTProto client that deletes posts from Telegram channels."""

    def __init__(
        self,
        config: Settings,
        client_factory: Callable[[str, int, str], Any] = _default_client,
    ) -> None:
        self._api_id = config.tg_api_id
        self._api_hash = config.tg_api_hash.get_secret_value() if config.tg_api_hash else ""
        self._session = config.tg_user_session.get_secret_value() if config.tg_user_session else ""
        self._factory = client_factory
        self._client: Any = None
        self._lock = asyncio.Lock()

    @property
    def configured(self) -> bool:
        return bool(self._api_id and self._api_hash and self._session)

    async def _ensure_client(self) -> Any:
        if self._client is None:
            if self._api_id is None:
                raise Notice(NOT_CONFIGURED)
            try:
                self._client = self._factory(self._session, self._api_id, self._api_hash)
            except BAD_STRING_SESSION_ERRORS as err:
                raise Notice(BAD_SESSION) from err
        if not self._client.is_connected():
            await self._client.connect()
        if not await self._client.is_user_authorized():
            await self._reset_client()
            raise Notice(BAD_SESSION)
        return self._client

    async def _reset_client(self) -> None:
        client, self._client = self._client, None
        if client is not None:
            with suppress(Exception):
                await asyncio.wait_for(client.disconnect(), timeout=DISCONNECT_TIMEOUT)

    async def warm(self) -> None:
        """Best-effort startup warm-up so the first deletion resolves private channels fast."""
        if not self.configured:
            return
        try:
            async with self._lock:
                try:
                    client = await asyncio.wait_for(self._ensure_client(), timeout=DELETE_TIMEOUT)
                    await asyncio.wait_for(client.get_dialogs(), timeout=DELETE_TIMEOUT)
                except Exception:
                    await self._reset_client()
                    raise
        except Exception as err:
            logger.warning("Channel deleter warm-up failed: %s", err)

    async def _delete_grouped(self, grouped: dict[int | str, list[int]]) -> int:
        try:
            client = await self._ensure_client()
            deleted = 0
            for chat_ref, msg_ids in grouped.items():
                entity = await _resolve_entity(client, chat_ref)
                deleted += _affected(await client.delete_messages(entity, msg_ids))
            return deleted
        except BAD_SESSION_ERRORS as err:
            await self._reset_client()
            raise Notice(BAD_SESSION) from err

    async def _delete_locked(self, grouped: dict[int | str, list[int]]) -> int:
        async with self._lock:
            try:
                return await self._delete_grouped(grouped)
            except (TimeoutError, OSError, asyncio.CancelledError):
                await self._reset_client()
                raise

    async def delete_posts(self, posts: Sequence[tuple[int | str, int]]) -> int:
        """Deletes every `(chat_ref, message_id)` in `posts`; returns Telegram's affected count."""
        if not self.configured:
            raise Notice(NOT_CONFIGURED)
        if not posts:
            return 0
        grouped = _group_posts(posts)
        try:
            return await asyncio.wait_for(self._delete_locked(grouped), timeout=DELETE_TIMEOUT)
        except Notice:
            raise
        except NO_RIGHTS_ERRORS as err:
            raise Notice(NO_RIGHTS) from err
        except NO_ACCESS_ERRORS as err:
            raise Notice(NO_ACCESS) from err
        except FloodWaitError as err:
            raise Notice(
                f"Telegram ограничил частоту запросов: подожди {err.seconds} сек."
            ) from err
        except (TimeoutError, OSError, RPCError) as err:
            logger.warning("MTProto channel delete failed: %s", err)
            raise Notice(TRY_LATER) from err

    async def close(self) -> None:
        async with self._lock:
            await self._reset_client()

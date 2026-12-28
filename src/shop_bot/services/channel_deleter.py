"""MTProto channel post deleter backed by a dedicated technical user account (Telethon).

Telegram Bot API forbids deleting messages older than 48 hours even for channel administrators.
The MTProto session comes either from the encrypted DB setting (`deleter_session`, set via the
Mini App) or, as fallback, from `TG_USER_SESSION` in `.env`.
"""

import asyncio
import logging
from collections import defaultdict
from collections.abc import Callable, Sequence
from contextlib import suppress
from typing import Any

from sqlalchemy.ext.asyncio import async_sessionmaker
from telethon import TelegramClient
from telethon.errors import FloodWaitError, RPCError
from telethon.sessions import StringSession

from shop_bot.config import Settings
from shop_bot.repos.settings import SettingsRepo
from shop_bot.services import channel_deleter_types as cdt
from shop_bot.services import secret_box
from shop_bot.services.channel_deleter_types import (
    BAD_SESSION,
    DELETE_TIMEOUT,
    NOT_CONFIGURED,
    RightsStatus,
)
from shop_bot.services.errors import Notice

logger = logging.getLogger(__name__)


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
        raise Notice(cdt.NO_CHANNEL) from err


class ChannelDeleter:
    """Lazy, serialized MTProto client that deletes posts from Telegram channels."""

    def __init__(
        self,
        config: Settings,
        client_factory: Callable[[str, int, str], Any] = _default_client,
    ) -> None:
        self._config = config
        self._api_id = config.tg_api_id
        self._api_hash = config.tg_api_hash.get_secret_value() if config.tg_api_hash else ""
        env = config.tg_user_session
        self._env_session = env.get_secret_value() if env else ""
        self._db_session = ""
        self._db_decrypt_error = ""
        self._db_load_error = ""
        self._session = self._env_session
        self._generation = 0
        self._factory = client_factory
        self._client: Any = None
        self._lock = asyncio.Lock()

    @property
    def generation(self) -> int:
        return self._generation

    @property
    def api_ready(self) -> bool:
        return bool(self._api_id and self._api_hash)

    @property
    def source(self) -> str:
        return "db" if self._db_session else ("env" if self._env_session else "none")

    @property
    def db_decrypt_error(self) -> str:
        return self._db_decrypt_error

    @property
    def db_load_error(self) -> str:
        return self._db_load_error

    def mark_load_error(self, message: str = cdt.LOAD_FAILED) -> None:
        self._db_load_error = message

    @property
    def configured(self) -> bool:
        return bool(self.api_ready and self._session)

    def _apply_db(self, db_session: str, decrypt_error: str = "") -> None:
        self._db_session = db_session
        self._db_decrypt_error = decrypt_error
        self._db_load_error = ""
        self._session = db_session or self._env_session
        self._generation += 1

    async def load_from_db(self, maker: async_sessionmaker) -> None:
        """Loads and decrypts `deleter_session` from DB, falling back to `.env` if absent/bad."""
        async with maker() as session:
            token = await SettingsRepo(session).get(cdt.SESSION_KEY)
        async with self._lock:
            await self._reset_client()
            if not token:
                self._apply_db("")
                return
            if self._config.deleter_secret_key is None:
                logger.warning("DELETER_SECRET_KEY unset; using TG_API_HASH fallback")
            try:
                plain = secret_box.decrypt(token, secret_box.derive_key(self._config))
            except (secret_box.SecretKeyMissing, secret_box.DecryptError) as err:
                logger.warning("Failed to decrypt stored deleter session: %s", type(err).__name__)
                self._apply_db("", cdt.DECRYPT_FAILED)
                return
            self._apply_db(plain)

    async def set_session(self, session_str: str) -> None:
        """Activates a DB-backed session under lock, replacing any previous client."""
        async with self._lock:
            await self._reset_client()
            self._apply_db(session_str)

    async def clear_session(self) -> None:
        """Clears the DB-backed session under lock and falls back to `.env` if configured."""
        async with self._lock:
            await self._reset_client()
            self._apply_db("")

    async def _ensure_client(self) -> Any:
        if self._client is None:
            if self._api_id is None:
                raise Notice(NOT_CONFIGURED)
            try:
                self._client = self._factory(self._session, self._api_id, self._api_hash)
            except cdt.BAD_STRING_SESSION_ERRORS as err:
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
                await asyncio.wait_for(client.disconnect(), timeout=cdt.DISCONNECT_TIMEOUT)

    async def warm(self) -> None:
        """Best-effort startup warm-up so the first deletion resolves private channels fast."""
        if not self.configured:
            return
        try:
            async with self._lock:
                try:
                    t = min(DELETE_TIMEOUT, 4.0)
                    client = await asyncio.wait_for(self._ensure_client(), timeout=t)
                    await asyncio.wait_for(client.get_dialogs(), timeout=t)
                except Exception:
                    await self._reset_client()
                    raise
        except Exception as err:
            logger.warning("Channel deleter warm-up failed: %s", type(err).__name__)

    async def _check_rights_locked(self, main_channel: int | str) -> RightsStatus:
        async with self._lock:
            try:
                client = await self._ensure_client()
                entity = await _resolve_entity(client, main_channel)
                perms = await client.get_permissions(entity, "me")
                ok = getattr(perms, "is_creator", False) or getattr(perms, "delete_messages", False)
                return RightsStatus(
                    ok, "ok" if ok else "no_rights", cdt.RIGHTS_OK if ok else cdt.NO_RIGHTS
                )
            except (TimeoutError, OSError, asyncio.CancelledError):
                await self._reset_client()
                raise

    async def _rights_error(self, err: Exception) -> RightsStatus:
        if isinstance(err, Notice):
            return cdt.notice_to_status(str(err))
        if isinstance(err, FloodWaitError):
            return RightsStatus(False, "error", cdt.flood_msg(err.seconds))
        for exc_types, code, message, reset in (
            (cdt.BAD_SESSION_ERRORS, "bad_session", BAD_SESSION, True),
            (cdt.NO_RIGHTS_ERRORS, "no_rights", cdt.NO_RIGHTS, False),
            (cdt.NO_ACCESS_ERRORS, "not_in_channel", cdt.NO_ACCESS, False),
            ((TimeoutError, OSError), "error", cdt.CHECK_FAILED, True),
        ):
            if isinstance(err, exc_types):
                if reset:
                    await self._reset_client()
                if code == "error":
                    logger.warning("MTProto rights check failed: %s", type(err).__name__)
                return RightsStatus(False, code, message)
        logger.warning("MTProto rights check failed: %s", type(err).__name__)
        return RightsStatus(False, "error", cdt.CHECK_FAILED)

    async def check_rights(self, main_channel: int | str | None) -> RightsStatus:
        """Checks live MTProto authorization and delete rights in `main_channel`."""
        if not self.configured:
            return RightsStatus(False, "bad_session", NOT_CONFIGURED)
        if not main_channel:
            return RightsStatus(False, "no_channel", cdt.NO_CHANNEL_CFG)
        try:
            return await asyncio.wait_for(
                self._check_rights_locked(main_channel), timeout=DELETE_TIMEOUT
            )
        except (Notice, RPCError, TimeoutError, OSError) as err:
            return await self._rights_error(err)

    async def disconnect_and_logout(self) -> None:
        """Best-effort Telegram `log_out()` and clears the DB-backed session under lock."""
        async with self._lock:
            try:
                if self.api_ready and self._db_session:
                    with suppress(Exception):
                        await asyncio.wait_for(self._logout_locked(), timeout=4.0)
            finally:
                await self._reset_client()
                self._apply_db("")

    async def _logout_locked(self) -> None:
        client = await self._ensure_client()
        await client.log_out()

    async def _delete_grouped(self, grouped: dict[int | str, list[int]]) -> int:
        try:
            client = await self._ensure_client()
            deleted = 0
            for chat_ref, msg_ids in grouped.items():
                entity = await _resolve_entity(client, chat_ref)
                deleted += _affected(await client.delete_messages(entity, msg_ids))
            return deleted
        except cdt.BAD_SESSION_ERRORS as err:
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
        except cdt.NO_RIGHTS_ERRORS as err:
            raise Notice(cdt.NO_RIGHTS) from err
        except cdt.NO_ACCESS_ERRORS as err:
            raise Notice(cdt.NO_ACCESS) from err
        except FloodWaitError as err:
            raise Notice(cdt.flood_msg(err.seconds)) from err
        except (TimeoutError, OSError, RPCError) as err:
            logger.warning("MTProto channel delete failed: %s", type(err).__name__)
            raise Notice(cdt.TRY_LATER) from err

    async def close(self) -> None:
        async with self._lock:
            await self._reset_client()

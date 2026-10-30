from __future__ import annotations

import asyncio
import contextlib
import logging
from pathlib import Path
from typing import Any

from telethon import TelegramClient

from shop_bot.config import Settings

logger = logging.getLogger(__name__)

UNAVAILABLE = "Копирование каналов недоступно: сервер не настроен. Обратитесь к администратору."


class CopierUnavailableError(Exception):
    """The copier cannot work on this server (no API credentials, no or dead session)."""


def _session_file(config: Settings) -> Path:
    path = Path(config.tg_session_path)
    return path if path.is_absolute() else Path.cwd() / path


class TelethonPool:
    """Long-lived Telethon clients, connected lazily and reused by every job.

    A .session file is a SQLite database that must never be opened by two clients at once,
    so there is exactly one client per file: the user account (reader, and writer when it
    can post) and the bot (writer fallback).
    """

    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._reader: TelegramClient | None = None
        self._bot: TelegramClient | None = None
        self._account: str | None = None

    @property
    def cached_account(self) -> str | None:
        return self._account

    @staticmethod
    def _credentials(config: Settings) -> tuple[int, str]:
        if config.tg_api_id is None or config.tg_api_hash is None:
            raise CopierUnavailableError(UNAVAILABLE)
        return config.tg_api_id, config.tg_api_hash.get_secret_value()

    async def reader(self, config: Settings) -> TelegramClient:
        async with self._lock:
            if self._reader is not None and self._reader.is_connected():
                return self._reader
            api_id, api_hash = self._credentials(config)
            session = _session_file(config)
            if not session.exists() and not Path(f"{session}.session").exists():
                raise CopierUnavailableError(UNAVAILABLE)
            client = self._reader or TelegramClient(
                str(session), api_id, api_hash, connection_retries=5, retry_delay=3, timeout=30
            )
            await client.connect()
            if not await client.is_user_authorized():
                with contextlib.suppress(Exception):
                    await client.disconnect()
                raise CopierUnavailableError(UNAVAILABLE)
            self._reader = client
            with contextlib.suppress(Exception):
                me = await client.get_me()
                self._account = getattr(me, "username", None) or self._account
            return client

    async def bot_writer(self, config: Settings) -> TelegramClient:
        async with self._lock:
            if self._bot is not None and self._bot.is_connected():
                return self._bot
            api_id, api_hash = self._credentials(config)
            client = self._bot or TelegramClient(
                str(_session_file(config).parent / "bot_writer.session"),
                api_id,
                api_hash,
                connection_retries=5,
                retry_delay=3,
                timeout=30,
            )
            # Telethon types start() as returning the client; inside a running loop it is a coroutine.
            await client.start(bot_token=config.bot_token.get_secret_value())  # ty: ignore[invalid-await]
            self._bot = client
            return client

    async def account_username(self, config: Settings) -> str | None:
        """The copier account's @username: the setting wins, else what get_me said (cached)."""
        if config.copier_account_username:
            return config.copier_account_username.lstrip("@")
        if self._account is None:
            with contextlib.suppress(Exception):
                await self.reader(config)
        return self._account

    def known_account(self, config: Settings) -> str | None:
        """Same, without connecting: for screens that must render instantly."""
        if config.copier_account_username:
            return config.copier_account_username.lstrip("@")
        return self._account

    async def close(self) -> None:
        async with self._lock:
            clients: list[Any] = [self._reader, self._bot]
            self._reader = self._bot = None
        for client in clients:
            if client is not None:
                with contextlib.suppress(Exception):
                    await client.disconnect()


POOL = TelethonPool()

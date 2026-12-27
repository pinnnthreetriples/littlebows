"""In-memory MTProto login flow for connecting the technical deleter account via the Mini App."""

import asyncio
import json
import logging
import time
from collections import deque
from collections.abc import Callable
from contextlib import suppress
from dataclasses import dataclass
from typing import Any

from telethon import TelegramClient
from telethon.errors import (
    FloodWaitError,
    PasswordHashInvalidError,
    PhoneCodeExpiredError,
    PhoneCodeInvalidError,
    PhoneNumberBannedError,
    PhoneNumberInvalidError,
    RPCError,
    SessionPasswordNeededError,
)
from telethon.sessions import StringSession

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal, secret_box
from shop_bot.services.channel_deleter import ChannelDeleter
from shop_bot.services.channel_deleter_types import (
    ACCOUNT_KEY,
    API_MISSING,
    DISCONNECT_TIMEOUT,
    SESSION_KEY,
    account_name,
    flood_msg,
    iso_now,
    mask_phone,
    normalize_code,
    normalize_phone,
    parse_channel_ref,
    public_account,
)
from shop_bot.services.channel_posts import CHANNEL_KEY
from shop_bot.services.errors import Notice

logger = logging.getLogger(__name__)
TTL = 300.0
MIN_START_INTERVAL = 30.0
MAX_STARTS_PER_HOUR = 5
HOUR = 3600.0
MAX_ATTEMPTS = 5
AUTH_TIMEOUT = 15.0
CONNECT_ACTION = "deleter_connect"


def _default_client(session_str: str, api_id: int, api_hash: str) -> Any:
    return TelegramClient(
        StringSession(session_str),
        api_id,
        api_hash,
        receive_updates=False,
        connection_retries=1,
        request_retries=1,
    )


async def _disconnect(client: Any) -> None:
    if client is not None:
        with suppress(Exception):
            await asyncio.wait_for(client.disconnect(), timeout=DISCONNECT_TIMEOUT)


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


class DeleterAuth:
    """Tracks per-admin pending MTProto login flows in memory (never writes secrets to logs)."""

    def __init__(
        self,
        config: Settings,
        client_factory: Callable[[str, int, str], Any] = _default_client,
    ) -> None:
        self._config = config
        self._factory = client_factory
        self._pending: dict[int, PendingAuth] = {}
        self._starts: dict[int, deque[float]] = {}
        self._lock = asyncio.Lock()

    def _check_rate_limit(self, admin_id: int, now: float) -> deque[float]:
        history = self._starts.setdefault(admin_id, deque())
        while history and now - history[0] >= HOUR:
            history.popleft()
        if history and now - history[-1] < MIN_START_INTERVAL:
            raise Notice("Подожди 30 секунд перед повторным запросом кода.")
        if len(history) >= MAX_STARTS_PER_HOUR:
            raise Notice("Слишком много запросов кода. Попробуй через час.")
        return history

    async def _drop_pending(self, admin_id: int) -> None:
        pending = self._pending.pop(admin_id, None)
        if pending is not None:
            await _disconnect(pending.client)

    async def _active(self, admin_id: int, step: str) -> PendingAuth:
        pending = self._pending.get(admin_id)
        if pending is None:
            raise Notice("Авторизация не начата или уже завершена. Запроси код заново.")
        if time.monotonic() >= pending.expires_at:
            await self._drop_pending(admin_id)
            raise Notice("Время ввода кода истекло. Запроси новый код.")
        if pending.step != step:
            raise Notice("Неверный шаг авторизации. Запроси код заново.")
        return pending

    async def pending_status(self, admin_id: int) -> dict[str, Any] | None:
        """Returns public pending-flow status, evicting expired flows."""
        async with self._lock:
            pending = self._pending.get(admin_id)
            if pending is None:
                return None
            remaining = int(pending.expires_at - time.monotonic())
            if remaining <= 0:
                await self._drop_pending(admin_id)
                return None
            return {
                "step": pending.step,
                "phone_mask": pending.phone_mask,
                "expires_in": remaining,
            }

    async def start(self, deleter: ChannelDeleter, admin_id: int, phone_raw: str) -> dict[str, Any]:
        """Connects a temporary Telethon client and asks Telegram to send a login code."""
        if not deleter.api_ready or self._config.tg_api_id is None or not self._config.tg_api_hash:
            raise Notice(API_MISSING)
        phone = normalize_phone(phone_raw)
        masked = mask_phone(phone)
        api_id, api_hash = self._config.tg_api_id, self._config.tg_api_hash.get_secret_value()
        async with self._lock:
            if deleter.source == "db":
                raise Notice("Аккаунт уже подключён. Сначала отключи его.")
            now = time.monotonic()
            history = self._check_rate_limit(admin_id, now)
            await self._drop_pending(admin_id)
            history.append(now)
            client = self._factory("", api_id, api_hash)
            try:
                await asyncio.wait_for(client.connect(), timeout=AUTH_TIMEOUT)
                sent = await asyncio.wait_for(client.send_code_request(phone), timeout=AUTH_TIMEOUT)
            except FloodWaitError as err:
                await _disconnect(client)
                raise Notice(flood_msg(err.seconds)) from err
            except PhoneNumberInvalidError as err:
                await _disconnect(client)
                raise Notice("Неверный номер телефона Telegram.") from err
            except PhoneNumberBannedError as err:
                await _disconnect(client)
                raise Notice("Этот номер заблокирован в Telegram.") from err
            except (RPCError, TimeoutError, OSError) as err:
                await _disconnect(client)
                logger.warning("Deleter auth start failed: %s", type(err).__name__)
                raise Notice("Не удалось отправить код в Telegram. Попробуй позже.") from err
            except BaseException:
                await _disconnect(client)
                raise
            self._pending[admin_id] = PendingAuth(
                admin_id, client, phone, masked, str(sent.phone_code_hash), "code", now + TTL
            )
            return {"step": "code", "phone_mask": masked, "expires_in": int(TTL)}

    async def _fail_attempt(self, admin_id: int, pending: PendingAuth, message: str) -> None:
        pending.attempts += 1
        if pending.attempts >= MAX_ATTEMPTS:
            await self._drop_pending(admin_id)
            raise Notice("Слишком много неверных попыток. Начни авторизацию заново.")
        raise Notice(message)

    async def _complete(
        self, uow: Uow, deleter: ChannelDeleter, admin_id: int, pending: PendingAuth
    ) -> dict[str, Any]:
        self._pending.pop(admin_id, None)
        client = pending.client
        try:
            me = await asyncio.wait_for(client.get_me(), timeout=AUTH_TIMEOUT)
            if me is None or getattr(me, "bot", False):
                raise Notice("Нужен обычный пользовательский аккаунт Telegram, а не бот.")
            session_str = str(client.session.save())
        except (RPCError, TimeoutError, OSError) as err:
            logger.warning("Deleter auth get_me failed: %s", type(err).__name__)
            raise Notice("Не удалось получить данные аккаунта. Начни заново.") from err
        finally:
            await _disconnect(client)
        try:
            token = secret_box.encrypt(session_str, secret_box.derive_key(self._config))
        except secret_box.SecretKeyMissing as err:
            raise Notice(API_MISSING) from err
        await deleter.set_session(session_str)
        try:
            ref = parse_channel_ref(await uow.settings.get(CHANNEL_KEY))
            status = await deleter.check_rights(ref)
            stored = {
                "tg_user_id": int(me.id),
                "username": getattr(me, "username", None) or "",
                "name": account_name(me),
                "phone_mask": pending.phone_mask,
                "connected_at": iso_now(),
                "last_error": "" if status.ok else status.message,
                "channel_status": status.to_dict(),
            }
            await uow.settings.set(SESSION_KEY, token)
            await uow.settings.set(ACCOUNT_KEY, json.dumps(stored, ensure_ascii=False))
            admin_journal.note(uow, admin_id, CONNECT_ACTION, f"id {stored['tg_user_id']}")
            await uow.commit()
        except BaseException:
            await deleter.clear_session()
            raise
        return {
            "connected": True,
            "account": public_account(stored),
            "channel_status": status.to_dict(),
        }

    async def verify(
        self, uow: Uow, deleter: ChannelDeleter, admin_id: int, code_raw: str
    ) -> dict[str, Any]:
        """Submits the Telegram login code; transitions to `password` when 2FA is enabled."""
        code = normalize_code(code_raw)
        async with self._lock:
            pending = await self._active(admin_id, "code")
            try:
                await asyncio.wait_for(
                    pending.client.sign_in(
                        phone=pending.phone, code=code, phone_code_hash=pending.phone_code_hash
                    ),
                    timeout=AUTH_TIMEOUT,
                )
            except SessionPasswordNeededError:
                pending.step, pending.attempts = "password", 0
                remaining = max(0, int(pending.expires_at - time.monotonic()))
                return {
                    "connected": False,
                    "step": "password",
                    "phone_mask": pending.phone_mask,
                    "expires_in": remaining,
                }
            except PhoneCodeExpiredError as err:
                await self._drop_pending(admin_id)
                raise Notice("Код устарел. Запроси новый.") from err
            except PhoneCodeInvalidError:
                await self._fail_attempt(admin_id, pending, "Неверный код. Попробуй ещё раз.")
            except FloodWaitError as err:
                raise Notice(flood_msg(err.seconds)) from err
            except (RPCError, TimeoutError, OSError) as err:
                await self._drop_pending(admin_id)
                logger.warning("Deleter auth verify failed: %s", type(err).__name__)
                raise Notice("Не удалось подтвердить код. Запроси новый.") from err
            return await self._complete(uow, deleter, admin_id, pending)

    async def password(
        self, uow: Uow, deleter: ChannelDeleter, admin_id: int, pwd: str
    ) -> dict[str, Any]:
        """Submits the Telegram 2FA cloud password for a pending login flow."""
        if not pwd:
            raise Notice("Введи облачный пароль 2FA.")
        async with self._lock:
            pending = await self._active(admin_id, "password")
            try:
                await asyncio.wait_for(pending.client.sign_in(password=pwd), timeout=AUTH_TIMEOUT)
            except PasswordHashInvalidError:
                await self._fail_attempt(admin_id, pending, "Неверный пароль 2FA.")
            except FloodWaitError as err:
                raise Notice(flood_msg(err.seconds)) from err
            except (RPCError, TimeoutError, OSError) as err:
                await self._drop_pending(admin_id)
                logger.warning("Deleter auth 2FA failed: %s", type(err).__name__)
                raise Notice("Не удалось войти по паролю. Начни заново.") from err
            return await self._complete(uow, deleter, admin_id, pending)

    async def cancel(self, admin_id: int) -> None:
        async with self._lock:
            await self._drop_pending(admin_id)

    async def close(self) -> None:
        async with self._lock:
            for admin_id in list(self._pending):
                await self._drop_pending(admin_id)

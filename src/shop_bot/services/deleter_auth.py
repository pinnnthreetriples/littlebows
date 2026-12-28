"""In-memory MTProto login flow for connecting the technical deleter account via the Mini App."""

import asyncio
import json
import logging
import time
from collections import deque
from collections.abc import Callable
from typing import Any

from sqlalchemy.ext.asyncio import async_sessionmaker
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
from shop_bot.repos.settings import SettingsRepo
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal, secret_box
from shop_bot.services.channel_deleter import ChannelDeleter
from shop_bot.services.channel_deleter_types import (
    ACCOUNT_KEY,
    API_MISSING,
    SESSION_KEY,
    PendingAuth,
    account_name,
    disconnect_quiet,
    flood_msg,
    iso_now,
    load_account_dict,
    logout_and_disconnect,
    mask_phone,
    normalize_code,
    normalize_phone,
    parse_channel_ref,
    public_account,
    run_shielded,
)
from shop_bot.services.channel_posts import CHANNEL_KEY
from shop_bot.services.errors import Notice

logger = logging.getLogger(__name__)
TTL, MIN_START_INTERVAL, MAX_STARTS_PER_HOUR, HOUR = 300.0, 30.0, 5, 3600.0
MAX_ATTEMPTS, AUTH_TIMEOUT = 5, 10.0
CONNECT_ACTION, DISCONNECT_ACTION = "deleter_connect", "deleter_disconnect"


def _default_client(session_str: str, api_id: int, api_hash: str) -> Any:
    return TelegramClient(
        StringSession(session_str),
        api_id,
        api_hash,
        receive_updates=False,
        connection_retries=1,
        request_retries=1,
    )


async def _clear_deleter_db(maker: async_sessionmaker, admin_id: int, label: str) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(SESSION_KEY, "")
        await uow.settings.set(ACCOUNT_KEY, "")
        admin_journal.note(uow, admin_id, DISCONNECT_ACTION, label)
        await uow.commit()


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
            await disconnect_quiet(pending.client)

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
            except BaseException as err:
                await disconnect_quiet(client)
                if isinstance(err, FloodWaitError):
                    raise Notice(flood_msg(err.seconds)) from err
                if isinstance(err, PhoneNumberInvalidError):
                    raise Notice("Неверный номер телефона Telegram.") from err
                if isinstance(err, PhoneNumberBannedError):
                    raise Notice("Этот номер заблокирован в Telegram.") from err
                if isinstance(err, RPCError | TimeoutError | OSError):
                    logger.warning("Deleter auth start failed: %s", type(err).__name__)
                    raise Notice("Не удалось отправить код в Telegram. Попробуй позже.") from err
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
            token = secret_box.encrypt(session_str, secret_box.derive_key(self._config))
        except (RPCError, TimeoutError, OSError) as err:
            await run_shielded(logout_and_disconnect(client))
            logger.warning("Deleter auth get_me failed: %s", type(err).__name__)
            raise Notice("Не удалось получить данные аккаунта. Начни заново.") from err
        except secret_box.SecretKeyMissing as err:
            await run_shielded(logout_and_disconnect(client))
            raise Notice(API_MISSING) from err
        except BaseException:
            await run_shielded(logout_and_disconnect(client))
            raise
        await disconnect_quiet(client)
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
            await run_shielded(deleter.disconnect_and_logout())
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
                pending.expires_at = time.monotonic() + TTL
                return {
                    "connected": False,
                    "step": "password",
                    "phone_mask": pending.phone_mask,
                    "expires_in": int(TTL),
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

    async def disconnect(
        self, maker: async_sessionmaker, deleter: ChannelDeleter, admin_id: int
    ) -> str:
        async with self._lock:
            async with maker() as session:
                stored = load_account_dict(await SettingsRepo(session).get(ACCOUNT_KEY))
            uid = stored.get("tg_user_id") if stored else None
            label = f"id {uid}" if uid else "аккаунт"
            try:
                await deleter.disconnect_and_logout()
            finally:
                await run_shielded(_clear_deleter_db(maker, admin_id, label))
            return deleter.source

    async def cancel(self, admin_id: int) -> None:
        async with self._lock:
            await self._drop_pending(admin_id)

    async def close(self) -> None:
        async with self._lock:
            for admin_id in list(self._pending):
                await self._drop_pending(admin_id)

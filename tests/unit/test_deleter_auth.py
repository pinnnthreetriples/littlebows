"""Unit tests for services/deleter_auth.py (login flow, 2FA, rate limits, TTL, no leaks)."""

import asyncio
import logging
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker
from telethon.errors import (
    FloodWaitError,
    PasswordHashInvalidError,
    PhoneCodeExpiredError,
    PhoneCodeInvalidError,
    PhoneNumberInvalidError,
    SessionPasswordNeededError,
)

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import deleter_auth, secret_box
from shop_bot.services.channel_deleter import ChannelDeleter
from shop_bot.services.channel_deleter_types import ACCOUNT_KEY, SESSION_KEY, RightsStatus
from shop_bot.services.deleter_auth import DeleterAuth, mask_phone, normalize_phone
from shop_bot.services.errors import Notice
from tests.handlers.harness import TEST_TOKEN
from tests.journal_rows import journal

ADMIN = 9001
RAW_PHONE = "+79991234567"
RAW_CODE = "12345"
RAW_PASS = "super-secret-2fa"  # noqa: S105 - fake test value
RAW_SESSION = "1BVtsOHIBu-real-session"


def _cfg(*, api_id: int | None = 12345, api_hash: str = "hash") -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        tg_api_id=api_id,
        tg_api_hash=api_hash,
        deleter_secret_key="box-key",  # noqa: S106 - fake test value
    )


def _fake_client(
    *,
    send_error: Exception | None = None,
    sign_in_side_effect=None,
    is_bot: bool = False,
):
    session = SimpleNamespace(save=lambda: RAW_SESSION)
    me = SimpleNamespace(
        id=777, username="tech_acc", first_name="Tech", last_name="Bot", bot=is_bot
    )
    return SimpleNamespace(
        session=session,
        connect=AsyncMock(),
        disconnect=AsyncMock(),
        send_code_request=(
            AsyncMock(side_effect=send_error)
            if send_error is not None
            else AsyncMock(return_value=SimpleNamespace(phone_code_hash="hash-123"))
        ),
        sign_in=AsyncMock(side_effect=sign_in_side_effect),
        get_me=AsyncMock(return_value=me),
        log_out=AsyncMock(),
    )


def _deleter(cfg: Settings) -> ChannelDeleter:
    d = ChannelDeleter(cfg)
    d.check_rights = AsyncMock(return_value=RightsStatus(True, "ok", "OK"))
    return d


def test_phone_normalize_and_mask() -> None:
    assert normalize_phone("+7 (999) 123-45.67") == RAW_PHONE
    assert mask_phone(RAW_PHONE) == "+7 •••• 4567"
    for bad in ("79991234567", "+123", "+7abc12345", ""):
        with pytest.raises(Notice):
            normalize_phone(bad)


async def test_full_login_without_2fa_encrypts_session_and_never_logs_secrets(
    sessionmaker: async_sessionmaker, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    cfg = _cfg()
    client = _fake_client()
    deleter = _deleter(cfg)
    auth = DeleterAuth(cfg, client_factory=lambda *_: client)

    started = await auth.start(deleter, ADMIN, "+7 999 123-45-67")
    assert started == {"step": "code", "phone_mask": "+7 •••• 4567", "expires_in": 300}
    resumed = await auth.pending_status(ADMIN)
    assert resumed is not None
    assert resumed["step"] == "code" and resumed["phone_mask"] == "+7 •••• 4567"
    assert 1 <= resumed["expires_in"] <= 300

    async with sessionmaker() as session:
        uow = Uow(session)
        done = await auth.verify(uow, deleter, ADMIN, "12 345")
        await uow.commit()

    assert done["connected"] is True
    assert done["account"]["tg_user_id"] == 777
    assert done["account"]["username"] == "tech_acc"
    assert done["channel_status"]["ok"] is True
    assert deleter.source == "db"
    client.disconnect.assert_awaited_once()
    assert await auth.pending_status(ADMIN) is None

    async with sessionmaker() as session:
        uow = Uow(session)
        enc = await uow.settings.get(SESSION_KEY)
        acc = await uow.settings.get(ACCOUNT_KEY)
    assert enc.startswith("v1:") and RAW_SESSION not in enc
    assert secret_box.decrypt(enc, secret_box.derive_key(cfg)) == RAW_SESSION
    assert RAW_PHONE not in acc
    assert any(a == "deleter_connect" for _, a, _, _, _ in await journal(sessionmaker))
    assert RAW_PHONE not in caplog.text and RAW_CODE not in caplog.text
    assert RAW_SESSION not in caplog.text


async def test_login_with_2fa_and_wrong_attempts_limit(sessionmaker: async_sessionmaker) -> None:
    cfg = _cfg()
    client = _fake_client(
        sign_in_side_effect=[
            SessionPasswordNeededError(None),
            PasswordHashInvalidError(None),
            None,
        ]
    )
    deleter = _deleter(cfg)
    auth = DeleterAuth(cfg, client_factory=lambda *_: client)

    await auth.start(deleter, ADMIN, RAW_PHONE)
    async with sessionmaker() as session:
        uow = Uow(session)
        step = await auth.verify(uow, deleter, ADMIN, RAW_CODE)
        assert step["connected"] is False and step["step"] == "password"
        assert step["expires_in"] == int(deleter_auth.TTL)
        with pytest.raises(Notice, match="Неверный пароль"):
            await auth.password(uow, deleter, ADMIN, "bad-pass")
        done = await auth.password(uow, deleter, ADMIN, RAW_PASS)
        await uow.commit()
    assert done["connected"] is True and deleter.source == "db"


async def test_rate_limit_max_attempts_bot_rejection_and_expiry(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = [1000.0]
    monkeypatch.setattr(deleter_auth.time, "monotonic", lambda: clock[0])
    cfg = _cfg()
    deleter = _deleter(cfg)
    client = _fake_client(sign_in_side_effect=PhoneCodeInvalidError(None))
    auth = DeleterAuth(cfg, client_factory=lambda *_: client)

    await auth.start(deleter, ADMIN, RAW_PHONE)
    with pytest.raises(Notice, match="30 секунд"):
        await auth.start(deleter, ADMIN, RAW_PHONE)

    async with sessionmaker() as session:
        uow = Uow(session)
        for _ in range(4):
            with pytest.raises(Notice, match="Неверный код"):
                await auth.verify(uow, deleter, ADMIN, RAW_CODE)
        with pytest.raises(Notice, match="Слишком много неверных"):
            await auth.verify(uow, deleter, ADMIN, RAW_CODE)
    assert await auth.pending_status(ADMIN) is None

    # Hourly limit: 4 more starts succeed (total 5), 6th refused
    for _ in range(4):
        clock[0] += 35.0
        auth_client = _fake_client()
        auth._factory = lambda *_a, c=auth_client: c
        await auth.start(deleter, ADMIN, RAW_PHONE)
    clock[0] += 35.0
    with pytest.raises(Notice, match="через час"):
        await auth.start(deleter, ADMIN, RAW_PHONE)

    # Expiry evicts pending flow
    clock[0] += 400.0
    assert await auth.pending_status(ADMIN) is None

    # Bot account rejected
    bot_client = _fake_client(is_bot=True)
    auth2 = DeleterAuth(cfg, client_factory=lambda *_: bot_client)
    await auth2.start(deleter, ADMIN, RAW_PHONE)
    async with sessionmaker() as session:
        with pytest.raises(Notice, match="не бот"):
            await auth2.verify(Uow(session), deleter, ADMIN, RAW_CODE)
    assert deleter.source == "none"
    bot_client.log_out.assert_awaited_once()

    # Expired code / flood wait / invalid phone
    exp_client = _fake_client(sign_in_side_effect=PhoneCodeExpiredError(None))
    auth3 = DeleterAuth(cfg, client_factory=lambda *_: exp_client)
    await auth3.start(deleter, ADMIN, RAW_PHONE)
    async with sessionmaker() as session:
        with pytest.raises(Notice, match="устарел"):
            await auth3.verify(Uow(session), deleter, ADMIN, RAW_CODE)

    for err, match in (
        (FloodWaitError(None, capture=42), "42 сек"),
        (PhoneNumberInvalidError(None), "Неверный номер"),
    ):
        a = DeleterAuth(cfg, client_factory=lambda *_a, e=err: _fake_client(send_error=e))
        with pytest.raises(Notice, match=match):
            await a.start(deleter, ADMIN, RAW_PHONE)

    # API missing & already connected
    with pytest.raises(Notice, match="TG_API_ID"):
        await DeleterAuth(_cfg(api_id=None)).start(deleter, ADMIN, RAW_PHONE)
    await deleter.set_session("db-sess")
    with pytest.raises(Notice, match="уже подключён"):
        await DeleterAuth(cfg).start(deleter, ADMIN, RAW_PHONE)
    await auth.close()


async def test_start_cancel_disconnects_and_throttles_failed_attempts() -> None:
    cfg = _cfg()
    deleter = _deleter(cfg)
    client = _fake_client()
    started = asyncio.Event()

    async def slow_send(_phone: str):
        started.set()
        await asyncio.sleep(10)

    client.send_code_request = AsyncMock(side_effect=slow_send)
    auth = DeleterAuth(cfg, client_factory=lambda *_: client)
    task = asyncio.create_task(auth.start(deleter, ADMIN, RAW_PHONE))
    await started.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    client.disconnect.assert_awaited_once()
    with pytest.raises(Notice, match="30 секунд"):
        await auth.start(deleter, ADMIN, RAW_PHONE)


async def test_complete_clears_session_on_commit_error_and_get_me_timeout(
    sessionmaker: async_sessionmaker,
) -> None:
    cfg = _cfg()
    deleter = _deleter(cfg)
    client = _fake_client()
    auth = DeleterAuth(cfg, client_factory=lambda *_: client)
    await auth.start(deleter, ADMIN, RAW_PHONE)
    async with sessionmaker() as session:
        uow = Uow(session)
        uow.commit = AsyncMock(side_effect=RuntimeError("db fail"))
        with pytest.raises(RuntimeError, match="db fail"):
            await auth.verify(uow, deleter, ADMIN, RAW_CODE)
    assert deleter.source == "none"

    timeout_client = _fake_client()
    timeout_client.get_me = AsyncMock(side_effect=TimeoutError())
    auth2 = DeleterAuth(cfg, client_factory=lambda *_: timeout_client)
    await auth2.start(deleter, ADMIN, RAW_PHONE)
    async with sessionmaker() as session:
        with pytest.raises(Notice, match="Не удалось получить данные"):
            await auth2.verify(Uow(session), deleter, ADMIN, RAW_CODE)
    assert deleter.source == "none"
    timeout_client.log_out.assert_awaited_once()
    timeout_client.disconnect.assert_awaited_once()

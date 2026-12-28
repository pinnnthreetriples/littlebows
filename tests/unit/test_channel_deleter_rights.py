"""Unit tests for ChannelDeleter dynamic DB/env source, rights check, and logout."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker
from telethon.errors import (
    ChannelPrivateError,
    ChatAdminRequiredError,
    FloodWaitError,
    RPCError,
    SessionRevokedError,
)

from shop_bot.config import Settings
from shop_bot.repos.settings import SettingsRepo
from shop_bot.services import channel_deleter_types as cdt
from shop_bot.services import secret_box
from shop_bot.services.channel_deleter import ChannelDeleter
from shop_bot.services.channel_deleter_types import (
    SESSION_KEY,
    mask_phone,
    parse_channel_ref,
    public_account,
)
from tests.handlers.harness import TEST_TOKEN


def _cfg(*, env_session: str = "", api_id: int | None = 12345, api_hash: str = "hash") -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        tg_api_id=api_id,
        tg_api_hash=api_hash,
        tg_user_session=env_session,
    )


def _client(
    *,
    authorized: bool = True,
    is_creator: bool = False,
    delete_messages: bool = True,
    perms_error: Exception | None = None,
    entity_error: Exception | None = None,
    logout_error: Exception | None = None,
):
    connected = False

    async def connect() -> None:
        nonlocal connected
        connected = True

    async def disconnect() -> None:
        nonlocal connected
        connected = False

    perms = SimpleNamespace(is_creator=is_creator, delete_messages=delete_messages)
    client = SimpleNamespace(
        is_connected=lambda: connected,
        connect=AsyncMock(side_effect=connect),
        disconnect=AsyncMock(side_effect=disconnect),
        is_user_authorized=AsyncMock(return_value=authorized),
        get_dialogs=AsyncMock(return_value=[]),
        get_input_entity=(
            AsyncMock(side_effect=entity_error)
            if entity_error is not None
            else AsyncMock(return_value="ENTITY")
        ),
        get_permissions=(
            AsyncMock(side_effect=perms_error)
            if perms_error is not None
            else AsyncMock(return_value=perms)
        ),
        log_out=AsyncMock(side_effect=logout_error),
    )
    return client


def test_parse_channel_ref() -> None:
    assert parse_channel_ref("") is None
    assert parse_channel_ref("@chan") == "@chan"
    assert parse_channel_ref("-10012345") == -10012345
    assert parse_channel_ref("12345") == -10012345
    assert parse_channel_ref("custom-ref") == "custom-ref"


async def test_load_from_db_precedence_and_decrypt_failure(
    sessionmaker: async_sessionmaker,
) -> None:
    cfg = _cfg(env_session="env-sess", api_hash="hash-1")
    token = secret_box.encrypt("db-sess", secret_box.derive_key(cfg))
    async with sessionmaker() as session:
        await SettingsRepo(session).set(SESSION_KEY, token)
        await session.commit()

    deleter = ChannelDeleter(cfg)
    assert deleter.source == "env"
    await deleter.load_from_db(sessionmaker)
    assert deleter.source == "db" and deleter._session == "db-sess"
    assert deleter.db_decrypt_error == ""

    other = _cfg(env_session="env-sess", api_hash="hash-other")
    fallback = ChannelDeleter(other)
    await fallback.load_from_db(sessionmaker)
    assert fallback.source == "env" and fallback._session == "env-sess"
    assert fallback.db_decrypt_error

    no_env = ChannelDeleter(_cfg(env_session="", api_hash="hash-other"))
    await no_env.load_from_db(sessionmaker)
    assert no_env.source == "none" and not no_env.configured
    assert no_env.db_decrypt_error


async def test_set_clear_and_disconnect_logout_fall_back_to_env() -> None:
    c = _client()
    deleter = ChannelDeleter(_cfg(env_session="env-sess"), client_factory=lambda *_: c)
    assert deleter.source == "env"
    await deleter.set_session("db-sess")
    assert deleter.source == "db" and deleter._session == "db-sess"

    await deleter.disconnect_and_logout()
    c.log_out.assert_awaited_once()
    c.disconnect.assert_awaited_once()
    assert deleter.source == "env" and deleter._session == "env-sess"

    c_dead = _client(logout_error=OSError("dead"))
    deleter_dead = ChannelDeleter(_cfg(env_session=""), client_factory=lambda *_: c_dead)
    await deleter_dead.set_session("db-sess")
    await deleter_dead.disconnect_and_logout()
    assert deleter_dead.source == "none" and not deleter_dead.configured


async def test_check_rights_statuses() -> None:
    assert (await ChannelDeleter(_cfg()).check_rights(-1001)).code == "bad_session"
    assert (await ChannelDeleter(_cfg(env_session="s")).check_rights(None)).code == "no_channel"

    ok = await ChannelDeleter(
        _cfg(env_session="s"), client_factory=lambda *_: _client(delete_messages=True)
    ).check_rights(-1001)
    assert ok.ok is True and ok.code == "ok"

    creator = await ChannelDeleter(
        _cfg(env_session="s"),
        client_factory=lambda *_: _client(is_creator=True, delete_messages=False),
    ).check_rights(-1001)
    assert creator.ok is True and creator.code == "ok"

    no_del = await ChannelDeleter(
        _cfg(env_session="s"), client_factory=lambda *_: _client(delete_messages=False)
    ).check_rights(-1001)
    assert no_del.ok is False and no_del.code == "no_rights"

    cases = [
        (_client(authorized=False), "bad_session"),
        (_client(entity_error=ValueError("missing")), "not_in_channel"),
        (_client(perms_error=SessionRevokedError(None)), "bad_session"),
        (_client(perms_error=ChatAdminRequiredError(None)), "no_rights"),
        (_client(perms_error=ChannelPrivateError(None)), "not_in_channel"),
        (_client(perms_error=FloodWaitError(None, capture=12)), "error"),
        (_client(perms_error=RPCError(None, "boom")), "error"),
        (_client(perms_error=TimeoutError()), "error"),
    ]
    for fake, expected in cases:
        res = await ChannelDeleter(
            _cfg(env_session="s"), client_factory=lambda *_args, f=fake: f
        ).check_rights(-1001)
        assert res.ok is False and res.code == expected


def test_mask_phone_variants() -> None:
    assert mask_phone("+79991234567") == "+7 •••• 4567"
    assert mask_phone("+12345") == "+1 •••• 45"
    assert mask_phone("+1234") == "••••"


async def test_generation_increments_and_env_logout_skipped() -> None:
    c = _client()
    deleter = ChannelDeleter(_cfg(env_session="env-sess"), client_factory=lambda *_: c)
    assert deleter.generation == 0
    await deleter.disconnect_and_logout()
    c.log_out.assert_not_awaited()
    assert deleter.generation == 1 and deleter.source == "env"
    await deleter.set_session("db-sess")
    assert deleter.generation == 2 and deleter.source == "db"
    await deleter.clear_session()
    assert deleter.generation == 3 and deleter.source == "env"


async def test_cancel_cleans_up_logout_and_check_rights() -> None:
    gate = asyncio.Event()

    async def slow_logout() -> None:
        gate.set()
        await asyncio.sleep(10)

    c = _client()
    c.log_out = AsyncMock(side_effect=slow_logout)
    deleter = ChannelDeleter(_cfg(env_session=""), client_factory=lambda *_: c)
    await deleter.set_session("db-sess")
    task = asyncio.create_task(deleter.disconnect_and_logout())
    await gate.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert deleter.source == "none" and deleter._client is None
    c.disconnect.assert_awaited()

    c2 = _client()
    gate2 = asyncio.Event()

    async def slow_perms(*_a):
        gate2.set()
        await asyncio.sleep(10)

    c2.get_permissions = AsyncMock(side_effect=slow_perms)
    d2 = ChannelDeleter(_cfg(env_session="s"), client_factory=lambda *_: c2)
    t2 = asyncio.create_task(d2.check_rights(-1001))
    await gate2.wait()
    t2.cancel()
    with pytest.raises(asyncio.CancelledError):
        await t2
    assert d2._client is None
    c2.disconnect.assert_awaited()


async def test_check_rights_lock_timeout_load_error_and_public_account(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("shop_bot.services.channel_deleter.DELETE_TIMEOUT", 0.05)
    d = ChannelDeleter(_cfg(env_session="s"), client_factory=lambda *_: _client())
    await d._lock.acquire()
    try:
        res = await d.check_rights(-1001)
    finally:
        d._lock.release()
    assert res.ok is False and res.code == "error"

    d.mark_load_error()
    assert d.db_load_error == cdt.LOAD_FAILED
    await d.set_session("db-sess")
    assert d.db_load_error == ""

    pub = public_account({"tg_user_id": None, "username": None, "name": "Ok"})
    assert (
        pub is not None and pub["tg_user_id"] == 0 and pub["username"] == "" and pub["name"] == "Ok"
    )

"""Unit tests for services/channel_deleter.py with a mocked Telethon client."""

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from telethon.errors import (
    AuthKeyDuplicatedError,
    AuthKeyInvalidError,
    AuthKeyUnregisteredError,
    ChannelIdInvalidError,
    ChannelPrivateError,
    ChatAdminRequiredError,
    FloodWaitError,
    MessageDeleteForbiddenError,
    RPCError,
    SessionExpiredError,
    SessionRevokedError,
    UserBannedInChannelError,
    UserDeactivatedError,
)

from shop_bot.config import Settings
from shop_bot.services import channel_deleter
from shop_bot.services.channel_deleter import ChannelDeleter
from shop_bot.services.errors import Notice
from tests.handlers.harness import TEST_TOKEN


def _cfg(*, session: str = "sess", api_id: int | None = 12345, api_hash: str = "hash") -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        tg_api_id=api_id,
        tg_api_hash=api_hash,
        tg_user_session=session,
    )


def _fake_client(
    *,
    authorized: bool = True,
    entity_error: Exception | None = None,
    delete_result=None,
    delete_error: Exception | None = None,
):
    client = SimpleNamespace()
    connected = False

    def is_connected() -> bool:
        return connected

    async def connect() -> None:
        nonlocal connected
        connected = True

    async def disconnect() -> None:
        nonlocal connected
        connected = False

    client.is_connected = is_connected
    client.connect = AsyncMock(side_effect=connect)
    client.disconnect = AsyncMock(side_effect=disconnect)
    client.is_user_authorized = AsyncMock(return_value=authorized)
    client.get_dialogs = AsyncMock(return_value=[])
    client.get_input_entity = (
        AsyncMock(side_effect=entity_error)
        if entity_error is not None
        else AsyncMock(return_value="ENTITY")
    )
    if delete_error is not None:
        client.delete_messages = AsyncMock(side_effect=delete_error)
    else:
        res = SimpleNamespace(pts_count=1) if delete_result is None else delete_result
        client.delete_messages = AsyncMock(return_value=res)
    return client


async def test_unconfigured_refuses_and_warm_is_noop() -> None:
    deleter = ChannelDeleter(_cfg(session=""))
    assert deleter.configured is False
    await deleter.warm()
    with pytest.raises(Notice, match="не настроен"):
        await deleter.delete_posts([(-1001, 1)])


async def test_empty_posts_returns_zero() -> None:
    client = _fake_client()
    deleter = ChannelDeleter(_cfg(), client_factory=lambda *_: client)
    assert await deleter.delete_posts([]) == 0
    client.connect.assert_not_awaited()


async def test_delete_groups_posts_and_handles_list_and_zero_affected() -> None:
    res = [SimpleNamespace(pts_count=2), SimpleNamespace(pts_count=0)]
    client = _fake_client(delete_result=res)
    deleter = ChannelDeleter(_cfg(), client_factory=lambda *_: client)
    assert await deleter.delete_posts([(-1001, 10), (-1001, 11), (-1001, 10)]) == 2
    client.delete_messages.assert_awaited_once_with("ENTITY", [10, 11])
    await deleter.close()
    client.disconnect.assert_awaited_once()


async def test_entity_resolution_falls_back_to_get_dialogs() -> None:
    client = _fake_client()
    client.get_input_entity = AsyncMock(side_effect=[ValueError("unknown"), "RESOLVED"])
    deleter = ChannelDeleter(_cfg(), client_factory=lambda *_: client)
    assert await deleter.delete_posts([(-1001, 5)]) == 1
    client.get_dialogs.assert_awaited_once()
    client.delete_messages.assert_awaited_once_with("RESOLVED", [5])


async def test_entity_still_missing_raises_notice() -> None:
    client = _fake_client(entity_error=ValueError("still unknown"))
    deleter = ChannelDeleter(_cfg(), client_factory=lambda *_: client)
    with pytest.raises(Notice, match="не состоит в основном канале"):
        await deleter.delete_posts([(-1001, 5)])


async def test_unauthorized_resets_client() -> None:
    client = _fake_client(authorized=False)
    deleter = ChannelDeleter(_cfg(), client_factory=lambda *_: client)
    with pytest.raises(Notice, match="недействительна"):
        await deleter.delete_posts([(-1001, 5)])
    assert deleter._client is None
    client.disconnect.assert_awaited_once()


@pytest.mark.parametrize(
    ("error", "match", "resets"),
    [
        (ChatAdminRequiredError(None), "нет прав", False),
        (MessageDeleteForbiddenError(None), "нет прав", False),
        (ChannelPrivateError(None), "нет доступа", False),
        (ChannelIdInvalidError(None), "нет доступа", False),
        (UserBannedInChannelError(None), "нет доступа", False),
        (AuthKeyUnregisteredError(None), "недействительна", True),
        (AuthKeyDuplicatedError(None), "недействительна", True),
        (AuthKeyInvalidError(None), "недействительна", True),
        (SessionExpiredError(None), "недействительна", True),
        (SessionRevokedError(None), "недействительна", True),
        (UserDeactivatedError(None), "недействительна", True),
        (FloodWaitError(None, capture=17), "17 сек", False),
        (RPCError(None, "boom"), "Попробуй чуть позже", False),
        (TimeoutError(), "Попробуй чуть позже", True),
        (OSError("connection reset"), "Попробуй чуть позже", True),
    ],
)
async def test_telethon_errors_mapped_to_notices(
    error: Exception, match: str, resets: bool
) -> None:
    client = _fake_client(delete_error=error)
    deleter = ChannelDeleter(_cfg(), client_factory=lambda *_: client)
    with pytest.raises(Notice, match=match):
        await deleter.delete_posts([(-1001, 5)])
    assert (deleter._client is None) is resets


async def test_warm_swallows_errors() -> None:
    client = _fake_client()
    client.get_dialogs = AsyncMock(side_effect=OSError("net down"))
    deleter = ChannelDeleter(_cfg(), client_factory=lambda *_: client)
    await deleter.warm()
    await deleter.close()


async def test_default_client_builds_unstarted_client() -> None:
    client = channel_deleter._default_client("", 12345, "hash")
    assert not client.is_connected()


async def test_warm_times_out_cleanly(monkeypatch: pytest.MonkeyPatch) -> None:
    import asyncio

    monkeypatch.setattr(channel_deleter, "DELETE_TIMEOUT", 0.05)

    async def hang() -> list:
        await asyncio.sleep(5)
        return []

    client = _fake_client()
    client.get_dialogs = AsyncMock(side_effect=hang)
    deleter = ChannelDeleter(_cfg(), client_factory=lambda *_: client)
    await deleter.warm()
    assert deleter._client is None
    client.disconnect.assert_awaited_once()


async def test_malformed_session_and_whitespace_config() -> None:
    def bad_factory(_s: str, _i: int, _h: str):
        raise ValueError("Not a valid string")

    deleter = ChannelDeleter(_cfg(session="bad"), client_factory=bad_factory)
    with pytest.raises(Notice, match="недействительна"):
        await deleter.delete_posts([(-1001, 5)])
    ws = Settings(bot_token=TEST_TOKEN, tg_api_id="   ", tg_api_hash="  ", tg_user_session="   ")
    assert ws.tg_api_id is None and ws.tg_api_hash is None and ws.tg_user_session is None
    assert ChannelDeleter(ws).configured is False


async def test_cancel_mid_delete_resets_client_and_none_result() -> None:
    import asyncio

    entered = asyncio.Event()

    async def stall(_e, _m):
        entered.set()
        await asyncio.sleep(5)

    client = _fake_client()
    client.delete_messages = AsyncMock(side_effect=stall)
    deleter = ChannelDeleter(_cfg(), client_factory=lambda *_: client)
    task = asyncio.create_task(deleter.delete_posts([(-1001, 5)]))
    await entered.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert deleter._client is None
    client.disconnect.assert_awaited_once()

    ok_client = _fake_client()
    ok_client.delete_messages = AsyncMock(return_value=None)
    assert (
        await ChannelDeleter(_cfg(), client_factory=lambda *_: ok_client).delete_posts([(-1001, 5)])
        == 0
    )

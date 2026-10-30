"""Clearing the target channel before a copy: batches, floods, missing rights."""

from __future__ import annotations

import asyncio
from datetime import datetime
from typing import Any
from unittest.mock import AsyncMock, MagicMock

import pytest
from telethon import types
from telethon.errors import (
    ChatAdminRequiredError,
    FloodWaitError,
    RPCError,
)

from shop_bot.services.copier.config import CopierConfig
from shop_bot.services.copier.engine import ChannelCopier
from shop_bot.services.copier.filter import DeletionFilter
from shop_bot.services.copier.report import send_job_report


class _AsyncIter:
    def __init__(self, items: list[Any]) -> None:
        self._iter = iter(items)

    def __aiter__(self) -> _AsyncIter:
        return self

    async def __anext__(self) -> Any:
        try:
            return next(self._iter)
        except StopIteration:
            raise StopAsyncIteration from None


@pytest.mark.asyncio
async def test_clear_target_batches_and_deletes() -> None:
    cfg = CopierConfig(source="src", target="dst", clear_target=True)
    writer = MagicMock()
    writer.iter_messages.return_value = _AsyncIter([MagicMock(id=i) for i in range(1, 251)])
    writer.delete_messages = AsyncMock()
    copier = ChannelCopier(MagicMock(), writer, cfg)
    copier.target_entity = "target_entity"
    assert await copier.clear_target() == 250
    assert writer.delete_messages.call_count == 3
    assert writer.delete_messages.call_args_list[0].args == ("target_entity", list(range(1, 101)))
    assert writer.delete_messages.call_args_list[0].kwargs == {"revoke": True}
    assert writer.delete_messages.call_args_list[1].args[1] == list(range(101, 201))
    assert writer.delete_messages.call_args_list[2].args[1] == list(range(201, 251))


@pytest.mark.asyncio
async def test_clear_target_handles_flood_wait() -> None:
    cfg = CopierConfig(source="src", target="dst")
    writer = MagicMock()
    writer.iter_messages.return_value = _AsyncIter([MagicMock(id=1)])
    flood_exc = FloodWaitError(request=None)
    flood_exc.seconds = 2
    calls = 0

    async def fake_delete(entity: Any, ids: list[int], revoke: bool = True) -> None:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise flood_exc

    writer.delete_messages = AsyncMock(side_effect=fake_delete)
    copier = ChannelCopier(MagicMock(), writer, cfg)
    copier._handle_flood = AsyncMock()
    assert await copier.clear_target() == 1
    copier._handle_flood.assert_awaited_once_with(flood_exc)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "exc",
    [ChatAdminRequiredError(request=None), RPCError(None, "CHAT_ADMIN_REQUIRED")],
)
async def test_clear_target_rights_errors(exc: Exception) -> None:
    writer = MagicMock()
    writer.iter_messages.return_value = _AsyncIter([MagicMock(id=1)])
    writer.delete_messages = AsyncMock(side_effect=exc)
    copier = ChannelCopier(MagicMock(), writer, CopierConfig(source="src", target="dst"))
    with pytest.raises(RuntimeError, match="нет прав администратора на 'Удаление сообщений'"):
        await copier.clear_target()


@pytest.mark.asyncio
async def test_clear_target_stops_on_cancel_event() -> None:
    cancel_event = asyncio.Event()
    cancel_event.set()
    writer = MagicMock()
    writer.iter_messages.return_value = _AsyncIter([MagicMock(id=1)])
    copier = ChannelCopier(
        MagicMock(), writer, CopierConfig(source="src", target="dst"), cancel_event=cancel_event
    )
    with pytest.raises(asyncio.CancelledError):
        await copier.clear_target()


@pytest.mark.asyncio
async def test_run_calls_clear_target_when_configured() -> None:
    reader, writer = MagicMock(), MagicMock()
    reader.iter_messages.return_value = _AsyncIter([])
    reader.get_messages = AsyncMock(return_value=[])
    writer.get_me = AsyncMock(return_value=MagicMock(premium=False))
    copier = ChannelCopier(
        reader, writer, CopierConfig(source="src", target="dst", clear_target=True)
    )
    copier._resolve_entities = AsyncMock()
    copier.clear_target = AsyncMock(return_value=12)
    assert (await copier.run())["cleared"] == 12
    copier.clear_target.assert_awaited_once()


@pytest.mark.asyncio
async def test_send_job_report_formatting() -> None:
    bot = MagicMock(send_message=AsyncMock())
    await send_job_report(
        bot, 123, "src", "dst", {"copied": 5, "failed": 0, "skipped": 1, "cleared": 42}
    )
    assert "• Очищено старых постов: <b>42</b>" in bot.send_message.call_args[0][1]
    bot.send_message.reset_mock()
    await send_job_report(
        bot, 123, "src", "dst", {"copied": 5, "failed": 0, "skipped": 1, "cleared": 0}
    )
    assert "Очищено" not in bot.send_message.call_args[0][1]


@pytest.mark.asyncio
async def test_clear_target_selective_filter() -> None:
    filt = DeletionFilter(
        date_ranges=[(datetime(2024, 9, 1), datetime(2024, 9, 30, 23, 59, 59))],
        post_ids={45, 48},
    )
    cfg = CopierConfig(source="src", target="dst", clear_mode="selective", deletion_filter=filt)
    writer = MagicMock()
    m1 = MagicMock(id=1, date=datetime(2024, 9, 10))
    m2 = MagicMock(id=45, date=datetime(2024, 10, 10))
    m3 = MagicMock(id=99, date=datetime(2024, 10, 10))
    writer.iter_messages.return_value = _AsyncIter([m1, m2, m3])
    writer.delete_messages = AsyncMock()
    copier = ChannelCopier(MagicMock(), writer, cfg)
    copier.target_entity = "target_entity"

    assert await copier.clear_target() == 2
    writer.delete_messages.assert_awaited_once_with("target_entity", [1, 45], revoke=True)


@pytest.mark.asyncio
async def test_send_job_report_selective_mode() -> None:
    bot = MagicMock(send_message=AsyncMock())
    filt = DeletionFilter(post_ids={45, 48})
    await send_job_report(
        bot,
        123,
        "src",
        "dst",
        {"copied": 5, "failed": 0, "skipped": 0, "cleared": 2},
        clear_mode="selective",
        deletion_filter=filt,
    )
    text = bot.send_message.call_args[0][1]
    assert "• Очищено старых постов (выборочно): <b>2</b>" in text
    assert "45, 48" in text


@pytest.mark.asyncio
async def test_clear_target_skips_service_messages() -> None:
    created = types.MessageService(
        id=1, peer_id=types.PeerChannel(1), date=None, action=types.MessageActionChannelCreate("t")
    )
    writer = MagicMock()
    writer.iter_messages.return_value = _AsyncIter([created, MagicMock(id=2)])
    writer.delete_messages = AsyncMock()
    copier = ChannelCopier(
        MagicMock(), writer, CopierConfig(source="src", target="dst", clear_target=True)
    )
    assert await copier.clear_target() == 1
    assert writer.delete_messages.call_args.args[1] == [2]

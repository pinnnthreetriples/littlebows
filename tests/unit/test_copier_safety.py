from __future__ import annotations

import asyncio
import time
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from telethon import types
from telethon.errors import (
    FloodWaitError,
    PeerFloodError,
    PremiumAccountRequiredError,
)

from shop_bot.services.copier.config import SAFETY_PRESETS, CopierConfig, FloodSafetyAbortError
from shop_bot.services.copier.engine import ChannelCopier


def test_safety_presets_structure() -> None:
    assert "safe" in SAFETY_PRESETS
    assert "fast" in SAFETY_PRESETS
    assert "paranoid" in SAFETY_PRESETS

    safe = SAFETY_PRESETS["safe"]
    assert safe.delay_min >= 2.0
    assert safe.delay_max > safe.delay_min
    assert safe.album_delay_min >= 3.0
    assert safe.batch_size <= 20
    assert safe.batch_pause_min >= 10.0


@pytest.mark.parametrize("preset", ["safe", "fast", "paranoid"])
def test_copier_config_defaults_from_preset(preset: str) -> None:
    cfg = CopierConfig(source="src", target="dst", preset=preset)
    assert cfg.pace.delay_min == SAFETY_PRESETS[preset].delay_min
    assert cfg.pace.batch_size == SAFETY_PRESETS[preset].batch_size


@pytest.mark.asyncio
async def test_flood_wait_exceeding_max_wait_aborts() -> None:
    copier = ChannelCopier(
        MagicMock(), MagicMock(), CopierConfig(source="src", target="dst", max_flood_wait=60)
    )
    flood_exc = FloodWaitError(request=None)
    flood_exc.seconds = 100
    with pytest.raises(RuntimeError, match="Превышен лимит ожидания Telegram"):
        await copier._handle_flood(flood_exc)


@pytest.mark.asyncio
async def test_consecutive_floods_aborts_to_prevent_ban() -> None:
    copier = ChannelCopier(
        MagicMock(),
        MagicMock(),
        CopierConfig(source="src", target="dst", max_consecutive_floods=3, max_flood_wait=300),
    )
    flood_exc = FloodWaitError(request=None)
    flood_exc.seconds = 5
    with patch("asyncio.sleep", new_callable=AsyncMock):
        await copier._handle_flood(flood_exc)
        assert copier.consecutive_floods == 1
        assert copier.delay_multiplier > 1.0
        await copier._handle_flood(flood_exc)
        assert copier.consecutive_floods == 2
        with pytest.raises(RuntimeError, match="ограничил отправку сообщений 3 раз подряд"):
            await copier._handle_flood(flood_exc)


@pytest.mark.asyncio
async def test_send_entities_resets_consecutive_floods_on_success() -> None:
    copier = ChannelCopier(MagicMock(), MagicMock(), CopierConfig(source="src", target="dst"))
    copier.consecutive_floods = 2
    mock_call = AsyncMock(return_value="sent_message")
    res = await copier._send_entities(mock_call, [])
    assert res == "sent_message"
    assert copier.consecutive_floods == 0


@pytest.mark.asyncio
async def test_peer_flood_error_aborts_immediately() -> None:
    copier = ChannelCopier(MagicMock(), MagicMock(), CopierConfig(source="src", target="dst"))
    msg = MagicMock(media=None, text="test", entities=[])
    copier._dispatch_send = AsyncMock(side_effect=PeerFloodError(request=None))
    with pytest.raises(RuntimeError, match="PeerFloodError"):
        await copier._send_one(msg)


@pytest.mark.asyncio
async def test_batch_pacing_triggers_cooldown_pause() -> None:
    cfg = CopierConfig(
        source="src",
        target="dst",
        batch_size=3,
        delay_min=1.0,
        delay_max=1.0,
        batch_pause_min=10.0,
        batch_pause_max=10.0,
    )
    copier = ChannelCopier(MagicMock(), MagicMock(), cfg)
    slept: list[float] = []

    async def fake_sleep(duration: float) -> None:
        slept.append(duration)

    with patch("asyncio.sleep", side_effect=fake_sleep):
        await copier._apply_pacing(is_album=False)
        assert copier.batch_count == 1
        assert len(slept) == 1
        await copier._apply_pacing(is_album=False)
        assert copier.batch_count == 2
        assert len(slept) == 2
        await copier._apply_pacing(is_album=False)
        assert copier.batch_count == 0
        assert len(slept) == 4
        assert slept[3] == pytest.approx(10.0)


@pytest.mark.asyncio
async def test_flood_safety_abort_not_swallowed_by_send_one() -> None:
    copier = ChannelCopier(MagicMock(), MagicMock(), CopierConfig(source="src", target="dst"))
    msg = MagicMock(media=MagicMock(), text="test")
    copier._dispatch_send = AsyncMock(
        side_effect=FloodSafetyAbortError("Превышен лимит ожидания Telegram")
    )
    with pytest.raises(FloodSafetyAbortError, match="Превышен лимит ожидания"):
        await copier._send_one(msg)
    assert copier.failed == 0


@pytest.mark.asyncio
async def test_send_entities_strips_nested_album_custom_emoji_on_premium_required() -> None:
    copier = ChannelCopier(MagicMock(), MagicMock(), CopierConfig(source="src", target="dst"))
    emoji = types.MessageEntityCustomEmoji(offset=0, length=2, document_id=123)
    bold = types.MessageEntityBold(offset=2, length=5)
    nested_entities = [[emoji, bold], [emoji]]
    calls: list[Any] = []

    async def mock_call(ents: Any) -> str:
        calls.append(ents)
        if len(calls) == 1:
            raise PremiumAccountRequiredError(request=None)
        return "success"

    result = await copier._send_entities(mock_call, nested_entities)
    assert result == "success"
    assert len(calls) == 2
    assert calls[1] == [[bold], []]


@pytest.mark.asyncio
async def test_cancel_event_interrupts_long_pause_quickly() -> None:
    copier = ChannelCopier(MagicMock(), MagicMock(), CopierConfig(source="src", target="dst"))
    asyncio.get_running_loop().call_later(0.05, copier.cancel_event.set)
    started = time.monotonic()
    with pytest.raises(asyncio.CancelledError):
        await copier._pause(30)
    assert time.monotonic() - started < 2


@pytest.mark.asyncio
async def test_flood_wait_and_pacing_are_cancellable() -> None:
    copier = ChannelCopier(MagicMock(), MagicMock(), CopierConfig(source="src", target="dst"))
    copier.cancel_event.set()
    flood_exc = FloodWaitError(request=None)
    flood_exc.seconds = 5
    with pytest.raises(asyncio.CancelledError):
        await copier._handle_flood(flood_exc)
    with pytest.raises(asyncio.CancelledError):
        await copier._apply_pacing()


@pytest.mark.asyncio
async def test_delay_multiplier_decays_after_successful_sends() -> None:
    copier = ChannelCopier(MagicMock(), MagicMock(), CopierConfig(source="src", target="dst"))
    copier.delay_multiplier = 2.0
    await copier._send_entities(AsyncMock(return_value="ok"), [])
    assert 1.0 < copier.delay_multiplier < 2.0
    for _ in range(100):
        await copier._send_entities(AsyncMock(return_value="ok"), [])
    assert copier.delay_multiplier == 1.0

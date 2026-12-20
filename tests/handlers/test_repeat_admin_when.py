"""«🔁 Повторяющиеся» → «⏱ Когда»: the two modes, the weekdays, the times and their refusals."""

from collections.abc import AsyncIterator

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin.repeat import repeat_section
from shop_bot.handlers.admin.repeat_inputs import on_interval, on_lang_time, on_time
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from tests.handlers.direct_messaging import Panel, labels, packed, repeat_made


@pytest.fixture
async def panel(uow: Uow, sessionmaker: async_sessionmaker) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)
    yield panel
    await panel.close()


async def _go(panel: Panel, action: str, broadcast_id: int, value: str = ""):
    return await repeat_section(panel.ctx, packed("repeat", action, broadcast_id, value))


async def test_the_screen_shows_the_schedule_and_the_controls_of_its_mode(panel: Panel) -> None:
    broadcast = await repeat_made(panel, "Акция")
    screen = await _go(panel, "when", broadcast.id)
    assert screen.text.startswith("Когда слать · «Акция»")
    assert "✅ 🔁 Каждые N" in labels(screen) and "📅 В заданное время" in labels(screen)
    assert any(b.startswith("⏱ Интервал: ") for b in labels(screen))
    daily = await _go(panel, "mode", broadcast.id, "daily")
    assert broadcast.mode == "daily"
    assert "✅ 📅 В заданное время" in labels(daily) and "🕒 Время: 12:00" in labels(daily)
    assert "🌍 Другое время для языков (0)" in labels(daily)
    assert not any(b.startswith("⏱ Интервал") for b in labels(daily))
    back = await _go(panel, "mode", broadcast.id, "interval")
    assert broadcast.mode == "interval" and "⏱ Интервал" in " ".join(labels(back))


async def test_an_unknown_mode_is_refused(panel: Panel) -> None:
    broadcast = await repeat_made(panel, "Акция")
    with pytest.raises(Notice, match="Неизвестный режим."):
        await _go(panel, "mode", broadcast.id, "weekly")
    assert broadcast.mode == "interval"


async def test_the_interval_is_asked_and_typed(panel: Panel) -> None:
    broadcast = await repeat_made(panel, "Акция")
    ask = await _go(panel, "interval", broadcast.id)
    assert "Сейчас: каждые " in ask.text and "Как часто слать?" in ask.text
    await on_interval(panel.message("3ч"), panel.ctx, await panel.input_payload())
    assert broadcast.interval_minutes == 180 and broadcast.mode == "interval"


async def test_weekdays_are_toggled_and_the_last_one_stays(panel: Panel) -> None:
    broadcast = await repeat_made(panel, "Акция", mode="daily")
    broadcast.weekdays = [0, 1]
    off = await _go(panel, "day", broadcast.id, "0")
    assert broadcast.weekdays == [1] and "▫️ пн" in labels(off) and "✅ вт" in labels(off)
    with pytest.raises(Notice, match="Нужен хотя бы один день недели."):
        await _go(panel, "day", broadcast.id, "1")
    on = await _go(panel, "day", broadcast.id, "6")
    assert broadcast.weekdays == [1, 6] and "✅ вс" in labels(on)
    for wrong in ("7", "x", ""):
        with pytest.raises(Notice, match="Неизвестный день."):
            await _go(panel, "day", broadcast.id, wrong)


async def test_the_time_is_asked_typed_and_a_wrong_one_is_refused(panel: Panel) -> None:
    broadcast = await repeat_made(panel, "Акция", mode="daily")
    ask = await _go(panel, "time", broadcast.id)
    assert "Сейчас: 12:00." in ask.text and "Во сколько слать?" in ask.text
    await on_time(panel.message("9:30"), panel.ctx, await panel.input_payload())
    assert broadcast.at_time == "09:30"
    await _go(panel, "time", broadcast.id)
    with pytest.raises(Notice, match="Напишите время так"):
        await on_time(panel.message("25:00"), panel.ctx, await panel.input_payload())


async def test_a_language_gets_its_own_time_and_loses_it_with_a_dash(panel: Panel) -> None:
    broadcast = await repeat_made(panel, "Акция", mode="daily")
    langs = await _go(panel, "ltimes", broadcast.id)
    assert "🌍 Другое время для языков." in langs.text and "⬅️ Назад" in labels(langs)
    ask = await _go(panel, "ltime", broadcast.id, "en")
    assert "как у всех, в 12:00" in ask.text
    await on_lang_time(panel.message("10:00"), panel.ctx, await panel.input_payload())
    assert broadcast.lang_times == {"en": "10:00"}
    ask = await _go(panel, "ltime", broadcast.id, "en")
    assert "Сейчас: 10:00." in ask.text
    await on_lang_time(panel.message("-"), panel.ctx, await panel.input_payload())
    assert broadcast.lang_times == {}
    with pytest.raises(Notice, match="Неизвестный язык."):
        await _go(panel, "ltime", broadcast.id, "xx")

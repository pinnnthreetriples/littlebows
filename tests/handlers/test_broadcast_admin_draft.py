"""«📨 Разовая рассылка»: the menu, the draft the owner sends, its buttons, languages and launch."""

from collections.abc import AsyncIterator
from typing import Any

import pytest
from aiogram.methods import DeleteMessage
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.repeat import RepeatBroadcast
from shop_bot.handlers.admin import broadcast
from shop_bot.handlers.admin.broadcast import (
    broadcast_section,
    on_links,
    on_message,
    on_variant,
)
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from tests.handlers.direct_messaging import Panel, calls, labels, packed
from tests.handlers.harness import ADMIN_ID, RecordingSession


@pytest.fixture
async def panel(uow: Uow, sessionmaker: async_sessionmaker) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)
    yield panel
    await panel.close()


async def _draft(panel: Panel, text: str = "Скидка до воскресенья") -> None:
    await broadcast_section(panel.ctx, packed("broadcast", "new"))
    await on_message(panel.message(text), panel.ctx, await panel.input_payload())


async def test_the_menu_counts_the_running_repeating_ones(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    session = panel.ctx.uow.session
    session.add(RepeatBroadcast(title="Акция", enabled=True))
    await session.flush()
    menu = await broadcast_section(panel.ctx, packed("broadcast"))
    assert labels(menu)[:3] == [
        "📨 Разовая рассылка",
        "🔁 Повторяющиеся (1 включено)",
        "🔔 Автоуведомления",
    ]
    assert "📣 Рассылка." in menu.text


async def test_the_new_broadcast_asks_for_a_message_with_a_way_out(panel: Panel) -> None:
    ask = await broadcast_section(panel.ctx, packed("broadcast", "new"))
    assert "Пришлите сюда сообщение" in ask.text and "Отменить после запуска нельзя" in ask.text
    assert labels(ask)[0] == "Отмена" and calls(ask)[0] == packed("broadcast").pack()
    assert (await panel.input_payload())["kind"] == "broadcast_msg"


@pytest.mark.parametrize("action", ["draft", "confirm", "send", "langs", "links", "cancel"])
async def test_without_a_message_every_draft_screen_asks_to_send_one(
    panel: Panel, action: str
) -> None:
    with pytest.raises(Notice, match="Сначала пришлите сообщение для рассылки."):
        await broadcast_section(panel.ctx, packed("broadcast", action))


async def test_a_sent_message_becomes_a_draft_with_every_control(panel: Panel) -> None:
    await _draft(panel)
    shown = panel.bot.session.calls[-1]
    assert "Сообщение выше — так его увидят клиенты" in str(getattr(shown, "text", ""))
    saved = (await panel.state.get_data())["broadcast"]
    assert saved["text"] == "Скидка до воскресенья" and saved["media"] is False
    assert (saved["chat_id"], saved["message_id"]) == (ADMIN_ID, 5)
    screen = await broadcast_section(panel.ctx, packed("broadcast", "draft"))
    assert labels(screen) == [
        "🔗 Кнопки-ссылки",
        "🌐 Перевести автоматически",
        "🌐 Текст на другом языке",
        "🚀 Отправить всем (0)",
        "Отмена",
    ]
    assert "Свой текст есть для: никого — всем уйдёт это сообщение." in screen.text
    assert screen.fresh


async def test_a_draft_kept_from_before_languages_still_opens(panel: Panel) -> None:
    await panel.ctx.put(broadcast={"chat_id": ADMIN_ID, "message_id": 5, "text": "Старый"})
    screen = await broadcast_section(panel.ctx, packed("broadcast", "langs"))
    assert "Для какого языка прислать свой вариант?" in screen.text


async def test_languages_show_which_have_their_own_text_and_the_main_one_is_missing(
    panel: Panel,
) -> None:
    await _draft(panel)
    langs = await broadcast_section(panel.ctx, packed("broadcast", "langs"))
    assert not any(b.startswith("🇷🇺") for b in labels(langs)) and "⬅️ К рассылке" in labels(langs)
    ask = await broadcast_section(panel.ctx, packed("broadcast", "variant", value="en"))
    assert "Пришлите вариант рассылки для языка" in ask.text
    await on_variant(panel.message("Hello"), panel.ctx, await panel.input_payload())
    saved = (await panel.state.get_data())["broadcast"]
    assert saved["variants"] == {"en": 5}
    again = await broadcast_section(panel.ctx, packed("broadcast", "langs"))
    assert any(b.startswith("✅ ") for b in labels(again))
    for wrong in ("ru", "xx"):
        with pytest.raises(Notice, match="Неизвестный язык."):
            await broadcast_section(panel.ctx, packed("broadcast", "variant", value=wrong))


async def test_a_replaced_variant_deletes_the_old_message(panel: Panel) -> None:
    await _draft(panel)
    await broadcast_section(panel.ctx, packed("broadcast", "variant", value="en"))
    await on_variant(panel.message("Hello"), panel.ctx, await panel.input_payload())
    await broadcast_section(panel.ctx, packed("broadcast", "variant", value="en"))
    await on_variant(panel.message("Hi"), panel.ctx, await panel.input_payload())
    assert isinstance(panel.bot.session, RecordingSession)
    deleted = [c for c in panel.bot.session.calls if isinstance(c, DeleteMessage)]
    assert (ADMIN_ID, 5) in [(c.chat_id, c.message_id) for c in deleted]


async def test_link_buttons_are_picked_toggled_and_an_own_one_is_added(panel: Panel) -> None:
    await _draft(panel)
    picker = await broadcast_section(panel.ctx, packed("broadcast", "links"))
    key = next(c.rpartition(":")[2] for c in calls(picker) if "pick" in c)
    chosen = await broadcast_section(panel.ctx, packed("broadcast", "pick", value=key))
    assert (await panel.state.get_data())["broadcast"]["buttons"]
    assert labels(chosen) != labels(picker)
    await broadcast_section(panel.ctx, packed("broadcast", "pick", value=key))
    assert (await panel.state.get_data())["broadcast"]["buttons"] == []
    ask = await broadcast_section(panel.ctx, packed("broadcast", "own"))
    assert labels(ask)[0] == "Отмена"
    await on_links(panel.message("Сайт | https://example.com"), panel.ctx, {})
    buttons = (await panel.state.get_data())["broadcast"]["buttons"]
    assert buttons and "Сайт" in str(buttons)


async def test_cancel_throws_the_draft_away_and_returns_to_the_menu(panel: Panel) -> None:
    await _draft(panel)
    menu = await broadcast_section(panel.ctx, packed("broadcast", "cancel"))
    assert "📣 Рассылка." in menu.text
    assert (await panel.state.get_data())["broadcast"] is None
    with pytest.raises(Notice, match="Сначала пришлите сообщение"):
        await broadcast_section(panel.ctx, packed("broadcast", "draft"))


async def test_automatic_translation_has_nothing_to_translate_without_a_text(
    panel: Panel,
) -> None:
    await panel.ctx.put(broadcast={"chat_id": ADMIN_ID, "message_id": 5, "text": "  "})
    with pytest.raises(Notice, match="Переводить нечего"):
        await broadcast_section(panel.ctx, packed("broadcast", "auto"))


async def test_sending_asks_again_then_starts_once_and_forgets_the_draft(
    panel: Panel, monkeypatch: pytest.MonkeyPatch
) -> None:
    started: list[Any] = []
    monkeypatch.setattr(broadcast, "spawn", started.append)
    monkeypatch.setattr(broadcast, "run", lambda *args: ("run", args[-1]))
    await _draft(panel)
    ask = await broadcast_section(panel.ctx, packed("broadcast", "confirm"))
    assert "Отменить её после запуска нельзя." in ask.text and labels(ask)[:2] == [
        "Да, отправить",
        "Нет",
    ]
    done = await broadcast_section(panel.ctx, packed("broadcast", "send"))
    assert "Рассылка запущена." in done.text and "⬅️ К рассылке" in labels(done)
    assert len(started) == 1 and started[0][0] == "run"
    assert (await panel.state.get_data())["broadcast"] is None

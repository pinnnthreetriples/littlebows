"""«🔁 Повторяющиеся» → «💬 Сообщение»: the messages, their languages, link buttons and example."""

from collections.abc import AsyncIterator

import pytest
from aiogram.methods import SendMessage, SendRichMessage
from aiogram.types import MessageEntity
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin.repeat import repeat_section
from shop_bot.handlers.admin.repeat_inputs import on_links, on_message
from shop_bot.repos.uow import Uow
from shop_bot.services.entities import utf16_len
from shop_bot.services.errors import Notice
from tests.handlers.direct_messaging import Panel, calls, labels, packed, repeat_made
from tests.handlers.harness import ADMIN_ID, RecordingSession
from tests.handlers.harness_calls import as_plain


@pytest.fixture
async def panel(uow: Uow, sessionmaker: async_sessionmaker) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)
    yield panel
    await panel.close()


async def _go(panel: Panel, action: str, broadcast_id: int, value: str = ""):
    return await repeat_section(panel.ctx, packed("repeat", action, broadcast_id, value))


async def _answer(panel: Panel, text: str) -> None:
    await on_message(panel.message(text), panel.ctx, await panel.input_payload())


async def test_the_list_of_messages_says_how_they_take_turns(panel: Panel) -> None:
    one = await repeat_made(panel, "Единственное")
    screen = await _go(panel, "msgs", one.id)
    assert "Оно одно: уходит каждый раз." in screen.text
    assert "1. 📝 Единственное" in labels(screen)
    two = await repeat_made(panel, "Первое", "Второе")
    screen = await _go(panel, "msgs", two.id)
    assert "Их 2: они уходят по очереди, по кругу (1, 2, 3, 1, 2…)." in screen.text
    assert "2. 📝 Второе" in labels(screen) and "➕ Добавить сообщение" in labels(screen)


async def test_one_message_has_its_controls_and_a_remove_button_only_among_several(
    panel: Panel,
) -> None:
    one = await repeat_made(panel, "Единственное")
    first = (await panel.ctx.uow.repeat.messages(one.id))[0]
    card = await _go(panel, "msg", one.id, str(first.id))
    assert "Текст: Единственное" in card.text or "Единственное" in card.text
    assert "🗑 Убрать это сообщение" not in labels(card)
    assert "⬅️ К сообщениям" in labels(card) and "🌐 Перевести автоматически" in labels(card)
    two = await repeat_made(panel, "Первое", "Второе")
    first = (await panel.ctx.uow.repeat.messages(two.id))[0]
    card = await _go(panel, "msg", two.id, str(first.id))
    assert "🗑 Убрать это сообщение" in labels(card)


async def test_in_the_wizard_a_message_card_adds_another_and_goes_on(panel: Panel) -> None:
    draft = await repeat_made(panel, "Первое", step=1)
    first = (await panel.ctx.uow.repeat.messages(draft.id))[0]
    card = await _go(panel, "msg", draft.id, str(first.id))
    assert card.text.startswith("Шаг 1 из 4 · Сообщение")
    assert "Отмена удалит эту рассылку: она ещё не сохранена." in card.text
    assert "➕ Добавить ещё сообщение" in labels(card)
    assert "Дальше: когда слать →" in labels(card) and "Отмена" in labels(card)


async def test_added_replaced_and_variant_messages_are_stored_where_the_question_said(
    panel: Panel,
) -> None:
    broadcast = await repeat_made(panel, "Первое")
    first = (await panel.ctx.uow.repeat.messages(broadcast.id))[0]
    ask = await _go(panel, "add", broadcast.id)
    assert "Пришлите ещё одно сообщение" in ask.text
    await _answer(panel, "Второе")
    assert [m.text for m in await panel.ctx.uow.repeat.messages(broadcast.id)] == [
        "Первое",
        "Второе",
    ]
    ask = await _go(panel, "replace", broadcast.id, str(first.id))
    assert "Оно заменит это." in ask.text and labels(ask)[0] == "Отмена"
    await _answer(panel, "Новое первое")
    assert first.text == "Новое первое"
    langs = await _go(panel, "langs", broadcast.id, str(first.id))
    assert not any(b.startswith("🇷🇺") for b in labels(langs))
    ask = await _go(panel, "variant", broadcast.id, f"{first.id}-en")
    assert "Пришлите вариант для языка" in ask.text
    await _answer(panel, "New first")
    assert first.variants["en"]["text"] == "New first"
    langs = await _go(panel, "langs", broadcast.id, str(first.id))
    assert any(b.startswith("✅ ") for b in labels(langs))


async def test_a_variant_for_an_unknown_or_the_main_language_is_refused(panel: Panel) -> None:
    broadcast = await repeat_made(panel, "Первое")
    first = (await panel.ctx.uow.repeat.messages(broadcast.id))[0]
    for lang in ("ru", "xx", ""):
        with pytest.raises(Notice, match="Неизвестный язык."):
            await _go(panel, "variant", broadcast.id, f"{first.id}-{lang}")


async def test_automatic_translation_fills_the_languages_without_their_own_text(
    panel: Panel,
) -> None:
    broadcast = await repeat_made(panel, "Скидка")
    first = (await panel.ctx.uow.repeat.messages(broadcast.id))[0]
    screen = await _go(panel, "auto", broadcast.id, str(first.id))
    assert screen.toast == "Переведено на все языки, где своего текста не было"
    assert first.variants


async def test_removing_a_message_asks_first_and_the_last_one_stays(panel: Panel) -> None:
    broadcast = await repeat_made(panel, "Первое", "Второе")
    first, second = await panel.ctx.uow.repeat.messages(broadcast.id)
    ask = await _go(panel, "rmmsg", broadcast.id, str(second.id))
    assert "Убрать сообщение «" in ask.text and labels(ask)[:2] == ["Да, убрать", "Нет"]
    done = await _go(panel, "rmok", broadcast.id, str(second.id))
    assert "Оно одно: уходит каждый раз." in done.text
    with pytest.raises(Notice, match="Последнее сообщение убрать нельзя"):
        await _go(panel, "rmok", broadcast.id, str(first.id))


async def test_the_example_sends_every_message_to_the_admin_and_the_screen_goes_below(
    panel: Panel,
) -> None:
    broadcast = await repeat_made(panel, "Первое", "Второе")
    screen = await _go(panel, "test", broadcast.id)
    assert screen.toast == "Пример отправлен вам отдельным сообщением (2 шт.)" and screen.fresh
    assert isinstance(panel.bot.session, RecordingSession)
    sent = [c for c in panel.bot.session.calls if isinstance(c, SendMessage | SendRichMessage)]
    assert [(c.chat_id, as_plain(c).text) for c in sent] == [
        (ADMIN_ID, "Первое"),
        (ADMIN_ID, "Второе"),
    ]


async def test_preview_keeps_plain_body_and_manual_blockquote(panel: Panel) -> None:
    broadcast = await repeat_made(panel, "Черновик")
    first = (await panel.ctx.uow.repeat.messages(broadcast.id))[0]
    await _go(panel, "replace", broadcast.id, str(first.id))
    text = "🎁 Акция дня\n\nОбычный текст с жирным.\n\nВыделенная цитата"
    entities = [
        MessageEntity(
            type="bold",
            offset=utf16_len(text[: text.index("жирным")]),
            length=utf16_len("жирным"),
        ),
        MessageEntity(
            type="blockquote",
            offset=utf16_len(text[: text.index("Выделенная цитата")]),
            length=utf16_len("Выделенная цитата"),
        ),
    ]
    await on_message(panel.message(text, entities), panel.ctx, await panel.input_payload())
    await _go(panel, "test", broadcast.id)
    assert isinstance(panel.bot.session, RecordingSession)
    rich_calls = [c for c in panel.bot.session.calls if isinstance(c, SendRichMessage)]
    assert rich_calls and rich_calls[-1].rich_message.html == (
        "<h3>🎁 Акция дня</h3>"
        "<p>Обычный текст с <b>жирным</b>.</p>"
        "<blockquote>Выделенная цитата</blockquote>"
    )


async def test_link_buttons_are_picked_removed_and_an_own_one_is_added(panel: Panel) -> None:
    broadcast = await repeat_made(panel, "Первое")
    first = (await panel.ctx.uow.repeat.messages(broadcast.id))[0]
    picker = await _go(panel, "links", broadcast.id, str(first.id))
    pick = next(c for c in calls(picker) if "pick" in c)
    key = pick.rpartition("-")[2]
    await _go(panel, "pick", broadcast.id, f"{first.id}-{key}")
    assert first.buttons
    await _go(panel, "pick", broadcast.id, f"{first.id}-{key}")
    assert first.buttons == []
    ask = await _go(panel, "own", broadcast.id, str(first.id))
    assert labels(ask)[0] == "Отмена"
    await on_links(
        panel.message("Сайт | https://example.com"), panel.ctx, await panel.input_payload()
    )
    assert "Сайт" in str(first.buttons)

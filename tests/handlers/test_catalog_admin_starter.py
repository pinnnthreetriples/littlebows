"""«🎬 Видео › Новичкам»: the offer, its count, order and channel videos, called straight."""

from collections.abc import AsyncIterator

import pytest
from aiogram.types import Chat
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin.video_starter import on_value, starter_section
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import CHANNEL, ENABLED
from shop_bot.services.errors import Notice
from tests.handlers.direct_messaging import Panel, labels, packed
from tests.unit.starter_fakes import setup


@pytest.fixture
async def panel(
    uow: Uow, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)

    async def get_chat(reference: int | str) -> Chat:
        return Chat(id=int(reference), type="channel", title="Новички")

    monkeypatch.setattr(panel.bot, "get_chat", get_chat)
    yield panel
    await panel.close()


async def _go(panel: Panel, action: str, item_id: int = 0, page: int = 1):
    data = packed("video_starter", action, item_id)
    data.page = page
    return await starter_section(panel.ctx, data)


async def _type(panel: Panel, action: str, text: str) -> None:
    await _go(panel, action)
    await on_value(panel.message(text), panel.ctx, await panel.input_payload())


async def test_the_overview_says_the_offer_is_ready_and_on(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await setup(sessionmaker)
    card = await _go(panel, "list")
    assert "🎬 Видео › Новичкам · ✅ включено" in card.text and "✅ Всё готово" in card.text
    assert (
        "📺 Канал «Новички» · готово 6 из 6" in card.text
        and "🔢 Выдаём: 5 первых видео" in card.text
    )
    assert "📋 Порядок: 6 поз. · начало: №3, №1, №5, №2, №6" in card.text
    assert {"⏸ Выключить", "🔢 Количество: 5", "📋 Порядок", "🎞 Видео канала"} <= set(labels(card))


async def test_the_overview_names_what_is_missing(panel: Panel) -> None:
    card = await _go(panel, "list")
    assert "📺 Канал не подключён" in card.text and "📋 Порядок не задан" in card.text
    assert "⚠️ Сначала подключите канал новичков" in card.text and "▶️ Включить" in labels(card)


async def test_the_switch_needs_a_valid_order_and_flips_the_offer(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await setup(sessionmaker)
    off = await _go(panel, "toggle")
    assert "✅ Подборка выключена." in off.text and "⏸ выключено" in off.text
    on = await _go(panel, "toggle")
    assert "✅ Подборка включена." in on.text
    await _go(panel, "toggle")
    await _go(panel, "clear")
    with pytest.raises(Notice, match="Добавьте и расставьте не менее 5 активных видео."):
        await _go(panel, "toggle")


async def test_the_order_is_filled_extended_and_cleared(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await setup(sessionmaker)
    with pytest.raises(Notice, match="Сначала выключите подборку."):
        await _go(panel, "clear")
    await _go(panel, "toggle")
    cleared = await _go(panel, "clear")
    assert "✅ Порядок очищен." in cleared.text and "Нужно позиций: 5 · задано: 0" in cleared.text
    with pytest.raises(Notice, match="Все готовые видео канала уже в порядке."):
        await _go(panel, "extend")
        await _go(panel, "extend")
    filled = await _go(panel, "autofill")
    assert "✅ Порядок по номерам постов: 6 поз." in filled.text
    assert "1. Пост №1" in filled.text and "6. Пост №6 · запас" in filled.text


async def test_refilling_an_enabled_offer_is_checked_and_an_empty_channel_is_refused(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await setup(sessionmaker)
    again = await _go(panel, "autofill")
    assert "✅ Порядок по номерам постов: 6 поз." in again.text
    await panel.ctx.uow.settings.set(CHANNEL, "-1004444444444")
    await panel.ctx.uow.settings.set(ENABLED, "0")
    with pytest.raises(Notice, match="В канале нет готовых видео"):
        await _go(panel, "autofill")


async def test_the_count_is_chosen_from_buttons_or_typed(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await setup(sessionmaker)
    shown = await _go(panel, "counts")
    assert "Сейчас: 5" in shown.text and "Все 6" in labels(shown) and "✓ 5" in labels(shown)
    done = await _go(panel, "preset", 6)
    assert "✅ Первых видео: 6." in done.text and "Выдаём: 6 первых видео" in done.text
    with pytest.raises(Notice, match="Выберите количество кнопкой"):
        await _go(panel, "preset", 0)
    with pytest.raises(Notice, match="Добавьте и расставьте не менее 7 активных видео."):
        await _go(panel, "preset", 7)
    await _type(panel, "count", "2")
    assert await panel.ctx.uow.settings.get_int("video_starter_count") == 2
    for bad in ("0", "x", "99999"):
        with pytest.raises(Notice, match="Нужно целое число от 1 до 1000."):
            await _type(panel, "count", bad)


async def test_the_channel_videos_and_the_scan_report_the_numbers(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await setup(sessionmaker)
    videos = await _go(panel, "channel_videos")
    assert "📦 Найдено: 6 · готовы к выдаче: 6" in videos.text and "Посты №1–№6" in videos.text
    scanned = await _go(panel, "scan")
    assert "🔄 Проверено: найдено видео — 6, готовы к выдаче — 6." in scanned.text
    empty = await _go(panel, "orders")
    assert "🪄 Расставить по номерам постов" in labels(empty)


async def test_the_inventory_marks_the_videos_in_the_order_and_appends_one(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await setup(sessionmaker, count=5)
    await _go(panel, "toggle")
    await _go(panel, "clear")
    shown = await _go(panel, "inventory")
    assert shown.text.startswith("📋 Видео канала новичков · 1/1") and "➕ Пост №3" in labels(shown)
    first = next(c for c in _callbacks(shown) if "append" in c)
    link_id = int(first.split(":")[3])
    added = await _go(panel, "append", link_id)
    assert any(label.startswith("✓ 1.") for label in labels(added))
    with pytest.raises(Notice, match="Видео недоступно."):
        await _go(panel, "append", 99999)


def _callbacks(screen) -> list[str]:
    return [b.callback for row in screen.rows for b in row if b.callback]


async def test_a_typed_order_is_saved_cleared_or_refused(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await setup(sessionmaker)
    await _go(panel, "toggle")
    ask = await _go(panel, "order")
    assert "Сейчас: 3, 1, 5, 2, 6, 4" in ask.text
    await _type(panel, "order", "1 2 3 4 5")
    assert len(await panel.ctx.uow.video_starter.sequence()) == 5
    with pytest.raises(Notice, match="Одно видео нельзя указать дважды."):
        await _type(panel, "order", "1, 1")
    with pytest.raises(Notice, match="Сначала добавьте все эти видео"):
        await _type(panel, "order", "90")
    with pytest.raises(Notice, match="Пришлите от 1 до 1000 номеров"):
        await _type(panel, "order", ", ,")
    await _type(panel, "order", "0")
    assert await panel.ctx.uow.video_starter.sequence() == []


async def test_without_a_channel_an_order_and_an_import_are_refused(panel: Panel) -> None:
    with pytest.raises(Notice, match="Сначала подключите канал новичков"):
        await _type(panel, "order", "1, 2")
    with pytest.raises(Notice, match="Сначала подключите канал новичков"):
        await _type(panel, "import", "https://t.me/c/5555555555/1")


async def test_an_import_adds_the_posts_of_the_channel_and_foreign_ones_are_refused(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await setup(sessionmaker, ordinary=0)
    await _go(panel, "import")
    await on_value(
        panel.message("https://t.me/c/5555555555/ 7-8"), panel.ctx, await panel.input_payload()
    )
    sent = [c for c in panel.bot.session.calls if type(c).__name__ == "SendMessage"]
    assert "Добавлено: 2." in str(sent[-1].text)
    with pytest.raises(Notice, match="Все видео должны быть из канала новичков."):
        await on_value(
            panel.message("https://t.me/c/1111111111/1"), panel.ctx, await panel.input_payload()
        )


async def test_a_question_left_from_an_old_screen_asks_to_reopen(panel: Panel) -> None:
    with pytest.raises(Notice, match="Откройте «Видео › Новичкам» заново."):
        await on_value(panel.message("x"), panel.ctx, {"action": "gone"})

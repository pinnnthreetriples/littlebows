"""«📊 Статистика» with its picture: drawn from the same numbers as the buttons, uploaded once
for the same numbers, switched to text and back, and text when the picture cannot be drawn."""

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from aiogram.types import BufferedInputFile
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin import stats_card
from shop_bot.services import uploads
from shop_bot.services.cards.model import Card
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import add_invoice, add_user

SCREEN_CALLS = {"SendPhoto", "EditMessageMedia", "SendMessage", "EditMessageText"}


@pytest.fixture(autouse=True)
def _fresh_uploads() -> Iterator[None]:
    uploads.forget_all()
    yield
    uploads.forget_all()


@pytest.fixture
def drawn(monkeypatch: pytest.MonkeyPatch) -> list[Card]:
    """The cards the screen asked to draw; the drawing itself is tested in tests/unit."""
    cards: list[Card] = []

    def fake_render(card: Card) -> bytes:
        cards.append(card)
        return b"png"

    monkeypatch.setattr(stats_card, "render", fake_render)
    return cards


def _last_screen(admin: Chatter) -> Any:
    return [c for c in admin.session.calls if type(c).__name__ in SCREEN_CALLS][-1]


def _tiles(card: Card) -> dict[str, str]:
    return {tile.label: tile.value for tile in card.tiles}


async def _open(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")


async def test_the_screen_comes_with_its_picture_uploaded(
    admin: Chatter, drawn: list[Card]
) -> None:
    await _open(admin)
    call = _last_screen(admin)
    assert type(call).__name__ == "SendPhoto"
    assert isinstance(call.photo, BufferedInputFile) and call.photo.data == b"png"
    assert call.caption.startswith("📊 Статистика")
    assert "📄 Текстом" in admin.buttons() and len(drawn) == 1


async def test_the_same_numbers_go_by_the_file_id_the_second_time(
    admin: Chatter, drawn: list[Card]
) -> None:
    await _open(admin)
    await admin.press("🔄 Обновить")
    call = _last_screen(admin)
    assert type(call).__name__ == "EditMessageMedia" and call.media.media == "p"
    assert len(drawn) == 1  # not drawn again either


async def test_text_mode_stays_on_across_periods_and_switches_back(
    admin: Chatter, drawn: list[Card]
) -> None:
    await _open(admin)
    await admin.press("📄 Текстом")
    assert type(_last_screen(admin)).__name__ == "SendMessage"
    await admin.press("7 дней")
    assert type(_last_screen(admin)).__name__ == "EditMessageText"
    assert "✅ 7 дней" in admin.buttons() and "🖼 Картинкой" in admin.buttons()
    await admin.press("🖼 Картинкой")
    assert type(_last_screen(admin)).__name__ == "SendPhoto"
    assert drawn[-1].subtitle.startswith("7 дней")


async def test_a_picture_that_cannot_be_drawn_leaves_the_text(
    admin: Chatter, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken(_card: Card) -> bytes:
        raise OSError("no font")

    monkeypatch.setattr(stats_card, "render", broken)
    await _open(admin)
    assert type(_last_screen(admin)).__name__ == "EditMessageText"  # the menu's text, edited
    assert admin.text().startswith("📊 Статистика")


async def test_the_card_shows_the_numbers_of_the_buttons(
    admin: Chatter, drawn: list[Card], sessionmaker: async_sessionmaker
) -> None:
    now = datetime.now(UTC).replace(tzinfo=None)
    async with sessionmaker() as s:
        add_user(s, 11, "buyer")
        await add_invoice(s, 11, now, stars=40)
        await s.commit()
    await _open(admin)
    tiles = _tiles(drawn[-1])
    assert tiles["Выручка"] == "40 Stars"
    assert f"👥 Новые {tiles['Новые']}" in admin.buttons()
    assert f"🔥 Активные {tiles['Активные']}" in admin.buttons()
    assert drawn[-1].charts == ()  # «Сегодня» has no bars
    await admin.press("7 дней")
    card = drawn[-1]
    revenue, new = card.charts
    assert len(revenue.days) == 7 and revenue.values[-1] == 40
    assert str(sum(new.values)) == _tiles(card)["Новые"]


async def test_bars_of_a_long_period_and_of_all_time(admin: Chatter, drawn: list[Card]) -> None:
    await _open(admin)
    await admin.press("30 дней")
    assert len(drawn[-1].charts[0].days) == 30
    await admin.press("Всего")
    card = drawn[-1]
    assert len(card.charts[0].days) == stats_card.ALL_DAYS
    assert all(tile.change is None for tile in card.tiles)  # nothing before all time
    today = card.charts[0].days[-1]
    assert card.charts[0].days[0] == today - timedelta(days=stats_card.ALL_DAYS - 1)


async def test_a_text_too_long_for_a_caption_goes_without_the_picture(
    admin: Chatter, drawn: list[Card], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(stats_card, "CAPTION_LIMIT", 10)
    await _open(admin)
    assert type(_last_screen(admin)).__name__ == "EditMessageText"
    assert drawn == []

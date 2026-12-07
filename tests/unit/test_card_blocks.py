"""The blocks of a card beyond the summary: bars of parts (`Rank`), pills, cut labels, the
height of a card and the limit Telegram puts on it."""

import io
from datetime import date

import pytest
from PIL import Image

from shop_bot.services.cards import paint as p
from shop_bot.services.cards import pills
from shop_bot.services.cards.draw import HEAD, MAX_HEIGHT, PAD, WIDTH, height, render
from shop_bot.services.cards.model import Card, Hero, Line, Rank, Row, Series, Tile, share, stack

FUNNEL = Rank(
    "Что сделали",
    (
        Line("Бесплатная попытка", "38 · 83%", 0.83, 5),
        Line("Вернулись на следующий день и купили ещё", "12 из 40 · 30%", 0.3, -4, "mint"),
        Line("Заблокировали бота", "31 · 67%", 0.67, tone="rose"),
        Line("Никуда", "0 · 0%", 0.0, 0),
        Line("Больше всех", "120%", 1.2),  # a share over the whole is drawn full, not past it
    ),
    note="видео 3 · доступ 1 · попытки 1",
    unit=" п.п.",
)


def _size(png: bytes) -> tuple[int, int]:
    with Image.open(io.BytesIO(png)) as image:
        assert image.format == "PNG"
        return image.size


def test_a_rank_is_drawn_and_counted_in_the_height() -> None:
    card = Card("ВОРОНКА", "7 дней", "01.12 – 07.12", (Hero(Tile("Пришли", "46", 12)), FUNNEL))
    assert _size(render(card)) == (WIDTH, height(card))
    bare = Card("ВОРОНКА", "7 дней", "", (Hero(Tile("Пришли", "46")),))
    assert height(card) > height(bare)


def test_a_rank_with_a_badge_and_without_lines() -> None:
    on = Rank("А · Колесо › Видео", (Line("Начали", "52", 1.0),), badge="ВКЛЮЧЁН")
    off = Rank("Б · Сундуки", (), badge="ВЫКЛЮЧЕН", badge_on=False)
    card = Card("СЦЕНАРИИ", "Сегодня", "07.12", (on, Row((Tile("Бросили", "7"),)), off))
    assert _size(render(card))[0] == WIDTH


def test_a_card_is_its_head_and_blocks_with_gaps() -> None:
    card = Card("X", "Сегодня", "", stack((Tile("a", "1"), Tile("b", "2"))))
    assert height(card) == p.px(PAD + HEAD + 112 + 12 + 76 + PAD)
    assert height(Card("X", "Сегодня", "")) == p.px(PAD + HEAD + PAD)


def test_a_card_too_tall_for_telegram_is_refused() -> None:
    tall = Card("X", "Сегодня", "", (FUNNEL,) * 40)
    assert height(tall) > MAX_HEIGHT
    with pytest.raises(ValueError):
        render(tall)


def test_a_label_too_long_is_cut_with_an_ellipsis() -> None:
    face = p.font("manrope-semibold", 9)
    room = p.px(60)
    cut = p.clip("Плательщиков за этот длинный период", face, room)
    assert cut.endswith("…") and face.getlength(cut) <= room
    assert p.clip("Оплат", face, room) == "Оплат"


def test_a_long_tile_label_next_to_its_pill_still_draws() -> None:
    row = Row((Tile("Плательщиков", "19", 12), Tile("Средний чек за период", "160", -4)))
    card = Card("ВЫРУЧКА", "7 дней", "", (row,))
    assert _size(render(card))[0] == WIDTH


@pytest.mark.parametrize(
    ("change", "way", "text"),
    [(12.4, 1, "12%"), (-3.6, -1, "4%"), (0.4, 0, "0%"), (-0.4, 0, "0%"), (0, 0, "0%")],
)
def test_a_change_rounds_to_its_pill(change: float, way: int, text: str) -> None:
    assert pills.trend(change) == way
    assert pills.change_text(change, "%") == text


def test_a_pill_without_a_triangle_is_narrower() -> None:
    assert pills.change_width(0, "%", 9.5) < pills.change_width(5, "%", 9.5)


def test_share_of_an_empty_whole_is_nothing() -> None:
    assert share(3, 4) == 0.75
    assert share(3, 0) == 0.0


def test_the_lists_of_numbers_of_a_card() -> None:
    series = Series("Новые по дням", (date(2026, 12, 7),), (3,), "3")
    card = Card("X", "", "", (*stack((Tile("a", "1"), Tile("b", "2"))), FUNNEL, series))
    assert [tile.label for tile in card.tiles] == ["a", "b"]
    assert card.charts == (series,) and card.ranks == (FUNNEL,)

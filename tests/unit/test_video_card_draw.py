"""services/cards/videos.py: the card is a PNG 1280 px wide; a number the owner did not set takes
its part away, and a long text still fits."""

import io
from dataclasses import replace

from PIL import Image

from shop_bot.services.cards.draw import WIDTH
from shop_bot.services.cards.videos import VideoCard, render

FULL = VideoCard(
    "ВИДЕО",
    "Купить видео",
    "60 Stars за видео · без повторов",
    "Купили сегодня",
    "14",
    "видео",
    (("В наличии", "5 876"), ("Купили за месяц", "89")),
    "Выдача сразу после оплаты",
)


def _size(card: VideoCard) -> tuple[int, int]:
    return Image.open(io.BytesIO(render(card))).size


def test_the_card_is_a_png_as_wide_as_the_others() -> None:
    data = render(FULL)
    assert data.startswith(b"\x89PNG")
    assert _size(FULL)[0] == WIDTH


def test_numbers_not_set_take_their_parts_away() -> None:
    full = _size(FULL)[1]
    no_today = _size(replace(FULL, today=""))[1]
    bare = _size(replace(FULL, today="", tiles=()))[1]
    assert full > no_today > bare


def test_long_texts_and_numbers_still_draw() -> None:
    card = replace(FULL, today="123456789", heading="Acheter des vidéos" * 3)
    assert _size(card)[0] == WIDTH


def test_the_same_texts_give_the_same_key() -> None:
    assert replace(FULL).key("videos") == FULL.key("videos")
    assert replace(FULL, today="15").key("videos") != FULL.key("videos")

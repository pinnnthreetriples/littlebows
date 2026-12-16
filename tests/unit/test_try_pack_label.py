"""The bot's button of a pack of tries: «1 попытка — 25 ⭐ ($0.50)», with the right form in each language."""

import pytest

from shop_bot.services.games.tries import pack_label
from shop_bot.services.i18n import using

PACKS = [
    ({"count": 1, "stars": 25, "cents": 50}, "1 попытка — 25 ⭐ ($0.50)"),
    ({"count": 5, "stars": 125, "cents": 250}, "5 попыток — 125 ⭐ ($2.50)"),
    ({"count": 10, "stars": 250, "cents": 500}, "10 попыток — 250 ⭐ ($5)"),
]


@pytest.mark.parametrize(("pack", "label"), PACKS)
def test_the_russian_label_declines_the_word(pack: dict[str, int], label: str) -> None:
    assert pack_label(pack) == label


def test_other_languages_have_their_own_forms() -> None:
    one, five, _ = (pack for pack, _ in PACKS)
    with using("en"):
        assert pack_label(one) == "1 try — 25 ⭐ ($0.50)"
        assert pack_label(five) == "5 tries — 125 ⭐ ($2.50)"
    with using("uk"):
        assert pack_label(one) == "1 спроба — 25 ⭐ ($0.50)"
        assert pack_label(five) == "5 спроб — 125 ⭐ ($2.50)"

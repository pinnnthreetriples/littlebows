import pytest

from shop_bot.services import seed_data
from shop_bot.services.i18n import BASE, LANGS, catalog, chain, guess

TRANSLATED = [code for code in LANGS if code != BASE]


def _default_labels() -> set[str]:
    return {
        button["text"]
        for spec in seed_data.SCREENS.values()
        for row in spec["rows"]
        for button in row
        if not button["action"].startswith("slot:")
    }


@pytest.mark.parametrize("lang", TRANSLATED)
def test_every_language_ships_the_same_keys_as_english(lang: str) -> None:
    english, shipped = catalog("en"), catalog(lang)
    for part in ("screens", "buttons"):
        assert set(shipped[part]) == set(english[part]), f"{lang}.json: {part}"
        assert all(value.strip() for value in shipped[part].values()), f"{lang}.json: {part}"


def test_translations_cover_the_default_screens_and_buttons() -> None:
    english = catalog("en")
    texts = {k for k, spec in seed_data.SCREENS.items() if spec.get("text") and k != "language"}
    texts.discard("channel_copier")  # the copier is not part of this shop
    assert set(english["screens"]) == texts
    copier = {b["text"] for row in seed_data.SCREENS["channel_copier"]["rows"] for b in row}
    labels = _default_labels() - copier - {"🤖 CryptoBot"}  # a brand name stays as it is
    assert set(english["buttons"]) == labels


def test_the_telegram_language_is_guessed_when_the_bot_speaks_it() -> None:
    assert guess("de-AT") == "de"
    assert guess("ja") == "en"
    assert guess(None) == "en"


def test_russian_needs_no_translation_and_others_fall_back_to_english() -> None:
    assert chain("ru") == []
    assert chain("en") == ["en"]
    assert chain("tr") == ["tr", "en"]

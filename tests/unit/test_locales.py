import re

import pytest

from shop_bot.services import seed_data
from shop_bot.services.i18n import BASE, LANGS, catalog, chain, guess, t, using
from tests.unit.messages_scan import message_keys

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
    for part in ("screens", "buttons", "messages"):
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


PLACEHOLDER = re.compile(r"\{(\w+)\}")


@pytest.mark.parametrize("lang", TRANSLATED)
def test_every_message_in_the_code_is_translated(lang: str) -> None:
    shipped = catalog(lang)["messages"]
    missing = {key: where for key, where in message_keys().items() if key not in shipped}
    assert not missing, f"{lang}.json has no translation for {missing}"
    assert set(shipped) <= set(message_keys()), f"{lang}.json: messages the code no longer uses"


@pytest.mark.parametrize("lang", TRANSLATED)
def test_translations_keep_the_placeholders(lang: str) -> None:
    for key, text in catalog(lang)["messages"].items():
        wanted = set(PLACEHOLDER.findall(key)) - {"word"}  # {word} is the Russian plural only
        assert set(PLACEHOLDER.findall(text)) == wanted, f"{lang}: {key!r} -> {text!r}"


def test_t_fills_in_values_in_the_current_language() -> None:
    assert t("Заказ №{id}", id=7) == "Заказ №7"
    with using("de"):
        assert t("Заказ №{id}", id=7) == "Bestellung Nr. 7"
        assert t("Нет такого текста") == "Нет такого текста"  # unknown: shown as written

"""The customer's language: chosen on the first /start, kept in users.lang.

Russian is the base: it lives in the screen's own text and in the code. Every other language
is a translation next to it; a missing one falls back to English, then to Russian."""

import json
from collections.abc import Generator
from contextlib import contextmanager
from contextvars import ContextVar
from functools import cache
from pathlib import Path
from typing import Any

BASE = "ru"
FALLBACK = "en"
LANGS: dict[str, str] = {
    "en": "🇬🇧 English",
    "de": "🇩🇪 Deutsch",
    "fr": "🇫🇷 Français",
    "es": "🇪🇸 Español",
    "it": "🇮🇹 Italiano",
    "pt": "🇵🇹 Português",
    "pl": "🇵🇱 Polski",
    "nl": "🇳🇱 Nederlands",
    "uk": "🇺🇦 Українська",
    "ru": "🇷🇺 Русский",
    "tr": "🇹🇷 Türkçe",
    "ar": "🇸🇦 العربية",
}
LOCALES = Path(__file__).resolve().parents[1] / "locales"

# Outside an update (jobs, notices to admins) the bot speaks the base language.
_LANG: ContextVar[str] = ContextVar("lang", default=BASE)


def current() -> str:
    return _LANG.get()


@contextmanager
def using(lang: str) -> Generator[None]:
    token = _LANG.set(lang if lang in LANGS else BASE)
    try:
        yield
    finally:
        _LANG.reset(token)


def guess(telegram_code: str | None) -> str:
    """The language of the user's Telegram app, when the bot speaks it."""
    code = (telegram_code or "")[:2].lower()
    return code if code in LANGS else FALLBACK


def chain(lang: str) -> list[str]:
    """Translations to try for `lang`, best first; the base text comes after them all."""
    return [] if lang == BASE else list(dict.fromkeys((lang, FALLBACK)))


PARTS = ("screens", "buttons", "messages")


@cache
def catalog(lang: str) -> dict[str, dict[str, str]]:
    """The shipped translations of `lang`: every part is there, empty when the file has none."""
    path = LOCALES / f"{lang}.json"
    data = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    return {part: data.get(part, {}) for part in PARTS}


def screen_body(screen: Any, lang: str | None = None) -> tuple[str, list[dict]]:
    """The screen's text and raw entities in `lang` (the current language by default)."""
    texts = screen.texts or {}
    for code in chain(lang or current()):
        if code in texts:
            return texts[code]["text"], list(texts[code]["entities"])
    return screen.text, list(screen.entities)


def set_screen_body(screen: Any, text: str, entities: list[dict]) -> None:
    lang = current()
    if lang == BASE:
        screen.text, screen.entities = text, entities
    else:  # a new dict, so SQLAlchemy sees the JSON change
        screen.texts = {**(screen.texts or {}), lang: {"text": text, "entities": entities}}


def button_label(button: Any) -> str:
    texts = getattr(button, "texts", None) or {}
    for code in chain(current()):
        if code in texts:
            return texts[code]
    return button.text


def set_button_label(button: Any, text: str) -> None:
    lang = current()
    if lang == BASE:
        button.text = text
    else:
        button.texts = {**(button.texts or {}), lang: text}


# A product's own columns per translated part: (text column, entities column).
PRODUCT_PARTS = {"name": ("name", "name_entities"), "desc": ("description", "entities")}
AUTO = "auto"  # in a language's texts: the parts a machine translated


def product_text(product: Any, part: str) -> tuple[str, list[dict]]:
    """The product's name or description ("name" / "desc") in the current language."""
    text_key, entities_key = PRODUCT_PARTS[part]
    texts = product.texts or {}
    for code in chain(current()):
        if text_key in texts.get(code, {}):
            return texts[code][text_key], list(texts[code][entities_key])
    return getattr(product, text_key), list(getattr(product, entities_key))


def has_product_text(product: Any, lang: str) -> bool:
    return lang == BASE or bool((product.texts or {}).get(lang))


def set_product_text(product: Any, part: str, text: str, entities: list[dict]) -> None:
    text_key, entities_key = PRODUCT_PARTS[part]
    lang = current()
    if lang == BASE:
        setattr(product, text_key, text)
        setattr(product, entities_key, entities)
        return
    texts = product.texts or {}
    current_own = texts.get(lang, {})
    auto = [key for key in current_own.get(AUTO, []) if key != part]  # typed by hand from now on
    own = {**current_own, text_key: text, entities_key: entities, AUTO: auto}
    product.texts = {**texts, lang: own}  # a new dict, so SQLAlchemy sees the JSON change


def set_auto_product_text(product: Any, lang: str, part: str, text: str) -> bool:
    """A machine translation into `lang`: it never replaces text the admin wrote by hand
    (or the Russian base), and a later translation may replace it. True when it was stored."""
    if lang == BASE:
        return False
    text_key, entities_key = PRODUCT_PARTS[part]
    texts = product.texts or {}
    own = texts.get(lang, {})
    if text_key in own and part not in own.get(AUTO, []):
        return False
    auto = [*dict.fromkeys([*own.get(AUTO, []), part])]
    product.texts = {
        **texts,
        lang: {**own, text_key: text, entities_key: [], AUTO: auto},
    }
    return True


def t(text: str, /, **values: object) -> str:
    """A message written in Russian in the code, in the current language, `values` filled in."""
    found = text
    for code in chain(current()):
        if text in catalog(code)["messages"]:
            found = catalog(code)["messages"][text]
            break
    return found.format(**values) if values else found


def mark(text: str) -> str:
    """Marks a message that is translated later with t(): a constant, a returned verdict."""
    return text

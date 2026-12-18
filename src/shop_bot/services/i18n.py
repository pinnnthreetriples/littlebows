"""The customer's language: chosen on the first /start, kept in users.lang.

Russian is the base: it lives in the screen's own text and in the code. Every other language
is a translation next to it; a missing one falls back to English, then to Russian."""

import hashlib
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


def edit_lang_key(user_id: int) -> str:
    """The setting with the language an admin edits texts in (and sees the shop in). It is kept
    apart from users.lang, which notices and broadcasts are sent in."""
    return f"edit_lang:{user_id}"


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


def source_hash(text: str, entities: list[dict] | None = None) -> str:
    """Identifies a Russian text with its formatting: a translation made for another one is stale."""
    raw = json.dumps([text, entities or []], sort_keys=True, ensure_ascii=False)
    return hashlib.sha1(raw.encode(), usedforsecurity=False).hexdigest()[:12]


def is_manual(entry: Any, source: str) -> bool:
    """An owner's own translation of exactly this Russian text: automatic ones leave it alone."""
    return isinstance(entry, dict) and bool(entry.get("manual")) and entry.get("src") == source


def set_screen_body(screen: Any, text: str, entities: list[dict]) -> None:
    lang = current()
    if lang == BASE:
        screen.text, screen.entities = text, entities
        return
    src = source_hash(screen.text, screen.entities)  # a new dict, so SQLAlchemy sees the change
    entry = {"text": text, "entities": entities, "manual": True, "src": src}
    screen.texts = {**(screen.texts or {}), lang: entry}


def label_text(entry: str | dict) -> str:
    """A translated label as stored: plain, or {"text", "manual", "src"} for the owner's own."""
    return entry["text"] if isinstance(entry, dict) else entry


def button_label(button: Any) -> str:
    texts = getattr(button, "texts", None) or {}
    for code in chain(current()):
        if code in texts:
            return label_text(texts[code])
    return button.text


def set_button_label(button: Any, text: str) -> None:
    lang = current()
    if lang == BASE:
        button.text = text
    else:
        entry = {"text": text, "manual": True, "src": source_hash(button.text)}
        button.texts = {**(button.texts or {}), lang: entry}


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

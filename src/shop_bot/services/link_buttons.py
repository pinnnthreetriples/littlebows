"""Buttons under a broadcast: the ready ones the admin picks from, and how a stored button becomes
a button of the keyboard.

A button is kept as a dict in a JSON column. `{"text", "url"}` is the admin's own link (the only
kind there was at first, so old rows stay readable); `{"preset": key}` is a ready one from
`PRESETS`: its label and what it opens are worked out when the message goes out, so the label comes
in the language of the person who gets it."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from aiogram.types import InlineKeyboardMarkup

from shop_bot.keyboards.builder import to_markup
from shop_bot.keyboards.callbacks import NavCb, SysCb
from shop_bot.services.errors import Notice
from shop_bot.services.games.buttons import PLAY
from shop_bot.services.i18n import BASE, catalog, chain, current, t, using
from shop_bot.services.render import BtnSpec, Rows

Stored = dict[str, Any]
CUSTOM = "x"  # the key of the n-th own link on the picker screen: «x0», «x1»…


@dataclass(frozen=True)
class Preset:
    key: str
    label: str  # in Russian; the buttons catalog and the messages catalog translate it
    about: str  # what a press does, in a few words, for the admin
    callback: str | None = None  # a press opens this screen of the bot (as under any bot message)
    web_app: bool = False  # a press opens the games Mini App
    style: str | None = None


PRESETS: dict[str, Preset] = {
    p.key: p
    for p in (
        Preset(
            "play",
            PLAY,
            "открывает игру",
            SysCb(name="games").pack(),  # while the game is closed
            web_app=True,
            style="success",
        ),
        Preset(
            "videos",
            "🎬 Купить видео",
            "открывает покупку видео",
            SysCb(name="videos").pack(),
            style="success",
        ),
        Preset(
            "games",
            "🍀 Зона удачи",
            "открывает «Зону удачи»",
            SysCb(name="games").pack(),
            style="success",
        ),
        Preset(
            "full_access",
            "💎 Полный доступ",
            "открывает тарифы",
            SysCb(name="full_access").pack(),
            style="primary",
        ),
        Preset("support", "💬 Поддержка", "открывает поддержку", NavCb(key="support").pack()),
        Preset("main", "🏠 В главное меню", "открывает главное меню", NavCb(key="main").pack()),
    )
}


def available(webapp_url: str) -> list[Preset]:
    """The ready buttons that work now: «Играть» needs the Mini App's address."""
    return [p for p in PRESETS.values() if webapp_url or not p.web_app]


def _say(label: str, lang: str | None) -> str:
    """The label in `lang`: a default button label or a message of the code, else as written."""
    with using(lang or BASE):
        for code in chain(current()):
            found = catalog(code)["buttons"].get(label)
            if found:
                return found
        return t(label)


def _spec(preset: Preset, webapp_url: str, lang: str | None, preview: bool) -> BtnSpec:
    text = _say(preset.label, lang)
    if preset.web_app and webapp_url:
        return BtnSpec(text, web_app=webapp_url, style=preset.style)
    # A preview goes to the admin, who must not be taken away from the draft: its button is idle.
    return BtnSpec(text, callback=None if preview else preset.callback, style=preset.style)


def rows(
    buttons: list[Stored], webapp_url: str, lang: str | None = None, preview: bool = False
) -> Rows:
    """The keyboard rows for stored buttons, one button to a row, labels in `lang`. `webapp_url`
    is what «Играть» opens; "" (the game is closed: new_game.games_url) and a press shows the
    bot's games screen."""
    found: Rows = []
    for button in buttons:
        preset = PRESETS.get(button.get("preset", ""))
        if preset is not None:
            found.append([_spec(preset, webapp_url, lang, preview)])
        elif "url" in button:
            found.append([BtnSpec(text=button["text"], url=button["url"])])
    return found


def markup(
    buttons: list[Stored], webapp_url: str, lang: str | None = None, preview: bool = False
) -> InlineKeyboardMarkup | None:
    return to_markup(rows(buttons, webapp_url, lang, preview))


def per_language(
    buttons: list[Stored], webapp_url: str
) -> Callable[[str | None], InlineKeyboardMarkup | None]:
    """`markup` for a person's language, built once per language: a broadcast has thousands of
    people and a dozen languages."""
    made: dict[str | None, InlineKeyboardMarkup | None] = {}

    def for_language(lang: str | None) -> InlineKeyboardMarkup | None:
        if lang not in made:
            made[lang] = markup(buttons, webapp_url, lang)
        return made[lang]

    return for_language


def has_callback(reply: InlineKeyboardMarkup | None) -> bool:
    """Whether a press under this keyboard reaches the bot (links and Mini Apps do not)."""
    return reply is not None and any(b.callback_data for row in reply.inline_keyboard for b in row)


def labels(buttons: list[Stored]) -> list[str]:
    """The names of the buttons as the admin knows them."""
    found = []
    for button in buttons:
        preset = PRESETS.get(button.get("preset", ""))
        if preset is not None:
            found.append(preset.label)
        elif "url" in button:
            found.append(button["text"])
    return found


def describe(buttons: list[Stored]) -> str:
    names = labels(buttons)
    return "🔗 Кнопки: " + ", ".join(names) if names else "🔗 Кнопок под сообщением нет."


def customs(buttons: list[Stored]) -> list[Stored]:
    return [b for b in buttons if "url" in b]


def toggle(buttons: list[Stored], key: str) -> list[Stored]:
    """The buttons after a press on the picker: a chosen ready button goes, a new one is added;
    an own link («x0»…) goes. The result is a new list, so a JSON column notices the change."""
    if key.startswith(CUSTOM) and key[len(CUSTOM) :].isdigit():
        own = customs(buttons)
        index = int(key[len(CUSTOM) :])
        if index >= len(own):
            raise Notice("Этой кнопки уже нет.")
        return [b for b in buttons if b is not own[index]]
    if key not in PRESETS:
        raise Notice("Такой кнопки нет.")
    if any(b.get("preset") == key for b in buttons):
        return [b for b in buttons if b.get("preset") != key]
    return [*buttons, {"preset": key}]


def with_links(buttons: list[Stored], added: Rows) -> list[Stored]:
    """The buttons plus own links typed by the admin (`parse_link_buttons` rows)."""
    return [*buttons, *({"text": row[0].text, "url": row[0].url} for row in added)]

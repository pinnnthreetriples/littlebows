from collections.abc import Iterable
from dataclasses import dataclass, field
from itertools import groupby
from typing import Protocol

from aiogram.types import MessageEntity

from shop_bot.keyboards.callbacks import ItemCb, NavCb, SysCb
from shop_bot.services.i18n import BASE, button_label
from shop_bot.services.i18n import current as current_language

# Telegram rejects empty texts: an icon-only button gets BLANK, a text-less screen EMPTY_TEXT.
BLANK = "\u3164"
EMPTY_TEXT = "\u2800"
STYLES = ("primary", "success", "danger")
RUSSIAN_ONLY = ("sys:topup_sbp",)  # СБП pays in roubles: only Russian-speaking users see it


@dataclass(frozen=True)
class BtnSpec:
    text: str
    callback: str | None = None
    url: str | None = None
    web_app: str | None = None  # opens this https page as a Mini App
    style: str | None = None
    icon: str | None = None
    look: str | None = None


Rows = list[list[BtnSpec]]


@dataclass
class Rendered:
    text: str
    entities: list[MessageEntity] = field(default_factory=list)
    photo: str | None = None
    rows: Rows = field(default_factory=list)
    fresh: bool = False
    toast: str | None = None  # shown over the button press that opened this screen
    live: str | None = None  # names a screen the bot keeps editing while it is the current one


class ButtonLike(Protocol):
    row: int
    pos: int
    text: str
    icon_emoji_id: str | None
    style: str | None
    action: str
    visible: bool


def action_to_spec(button: ButtonLike, arg: int, screen: str = "") -> BtnSpec | None:
    kind, _, value = button.action.partition(":")
    style = button.style if button.style in STYLES else None
    base = {"text": button_label(button), "style": style, "icon": button.icon_emoji_id}
    if kind == "url" and value:
        return BtnSpec(url=value, **base)
    if kind == "screen" and value:
        return BtnSpec(callback=NavCb(key=value).pack(), **base)
    if kind == "sys" and value:
        return BtnSpec(callback=SysCb(name=value, arg=arg).pack(), **base)
    if kind == "item" and value.isdigit():
        return BtnSpec(callback=ItemCb(product_id=int(value), back=screen).pack(), **base)
    return None


def slot_name(button: ButtonLike) -> str | None:
    kind, _, value = button.action.partition(":")
    return value if kind == "slot" else None


def build_rows(
    buttons: Iterable[ButtonLike], arg: int, slots: dict[str, Rows], screen: str = ""
) -> Rows:
    """`screen` is the key of the screen being built: product buttons return to it."""
    rows: Rows = []
    russian = current_language() == BASE
    ordered = sorted(
        (b for b in buttons if b.visible and (russian or b.action not in RUSSIAN_ONLY)),
        key=lambda b: (b.row, b.pos),
    )
    for _, group in groupby(ordered, key=lambda b: b.row):
        current: list[BtnSpec] = []
        for button in group:
            name = slot_name(button)
            if name is not None:
                rows.extend(slots.get(name, []))
                continue
            spec = action_to_spec(button, arg, screen)
            if spec is not None:
                current.append(spec)
        if current:
            rows.append(current)
    return rows

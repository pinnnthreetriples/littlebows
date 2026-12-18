from collections.abc import Iterable
from dataclasses import dataclass, field
from itertools import groupby
from typing import Protocol

from aiogram.types import MessageEntity, ReplyKeyboardMarkup

from shop_bot.keyboards.callbacks import NavCb, SysCb
from shop_bot.services.i18n import button_label
from shop_bot.services.rich import Parts

# Telegram rejects empty texts: an icon-only button gets BLANK, a text-less screen EMPTY_TEXT.
BLANK = "\u3164"
EMPTY_TEXT = "\u2800"
STYLES = ("primary", "success", "danger")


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


@dataclass(frozen=True)
class Media:
    """The one picture, GIF (a Telegram animation) or video above a screen's text.

    A picture the bot draws itself (a card of numbers) has no Telegram file yet: it comes as
    `upload`, the image's bytes, and `file_id` is then the key it is remembered by
    (services/uploads.py), so the same picture is uploaded once."""

    file_id: str
    kind: str = "photo"
    spoiler: bool = False
    caption_above: bool = False
    upload: bytes | None = field(default=None, repr=False)


@dataclass
class Rendered:
    text: str
    entities: list[MessageEntity] = field(default_factory=list)
    photo: str | None = None
    rows: Rows = field(default_factory=list)
    fresh: bool = False
    no_preview: bool = False  # the links in the text do not open a preview card
    toast: str | None = None  # shown over the button press that opened this screen
    live: str | None = None  # names a screen the bot keeps editing while it is the current one
    # The menu under the chat. It rides on the screen's own message when that has no buttons;
    # otherwise a short note carries it (handlers/ui.py).
    reply_keyboard: ReplyKeyboardMarkup | None = None
    # `photo` is the file id of a photo only (what Discord shows); a GIF or a video lives in
    # `media` alone. Either one given makes the other agree. A drawn picture (`Media.upload`)
    # has no file id yet, so `photo` stays empty for it.
    media: Media | None = None
    # The parts compose() made the text of (services/rich.py): without media the screen is sent
    # and edited as a rich message while they still make its text; the plain one is the fallback.
    rich: Parts | None = None
    # Set by the screens a button or a menu key opens (handlers/ui.py): only they go rich. A message
    # that arrives on its own (a notice with its timer, a delivery, a reminder) stays plain.
    navigated: bool = False

    def __post_init__(self) -> None:
        if self.media is None and self.photo:
            self.media = Media(self.photo)
        media = self.media
        own_file = media is not None and media.kind == "photo" and media.upload is None
        self.photo = media.file_id if media and own_file else None


class ButtonLike(Protocol):
    row: int
    pos: int
    text: str
    icon_emoji_id: str | None
    style: str | None
    action: str
    visible: bool


def action_to_spec(button: ButtonLike, arg: int) -> BtnSpec | None:
    kind, _, value = button.action.partition(":")
    style = button.style if button.style in STYLES else None
    base = {"text": button_label(button), "style": style, "icon": button.icon_emoji_id}
    if kind == "url" and value:
        return BtnSpec(url=value, **base)
    if kind == "screen" and value:
        return BtnSpec(callback=NavCb(key=value).pack(), **base)
    if kind == "sys" and value:
        return BtnSpec(callback=SysCb(name=value, arg=arg).pack(), **base)
    return None


def slot_name(button: ButtonLike) -> str | None:
    kind, _, value = button.action.partition(":")
    return value if kind == "slot" else None


def build_rows(buttons: Iterable[ButtonLike], arg: int, slots: dict[str, Rows]) -> Rows:
    rows: Rows = []
    ordered = sorted(
        (b for b in buttons if b.visible),
        key=lambda b: (b.row, b.pos),
    )
    for _, group in groupby(ordered, key=lambda b: b.row):
        current: list[BtnSpec] = []
        for button in group:
            name = slot_name(button)
            if name is not None:
                rows.extend(slots.get(name, []))
                continue
            spec = action_to_spec(button, arg)
            if spec is not None:
                current.append(spec)
        if current:
            rows.append(current)
    return rows

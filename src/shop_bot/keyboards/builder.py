import re
from dataclasses import replace

from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    ReplyKeyboardMarkup,
    WebAppInfo,
)

from shop_bot.keyboards.callbacks import NoopCb
from shop_bot.services.render import BtnSpec, Rows

# One emoji: a pictograph or a flag, with skin tones, variation selectors, keycaps and ZWJ joins.
_EMOJI = (
    r"(?:[\U0001F1E6-\U0001F1FF]{2}"
    r"|[#*0-9]️?⃣"
    r"|[←-⯿〰〽㊗㊙\U0001F000-\U0001FAFF]"
    r"[️\U0001F3FB-\U0001F3FF]*)"
)
LEADING_EMOJI = re.compile(rf"^(?:{_EMOJI}(?:‍{_EMOJI})*\s*)+")
# Telegram's default look, chosen on purpose: admin_colored leaves such a button uncoloured.
PLAIN = "plain"


def button_text(spec: BtnSpec) -> str:
    """With a premium icon the plain emoji at the start of the label would show twice."""
    if not spec.icon:
        return spec.text
    return LEADING_EMOJI.sub("", spec.text) or spec.text


def admin_colored(rows: Rows) -> Rows:
    """Admin buttons are red unless coloured on purpose, so they stand out from Telegram's
    theme; samples (no-op buttons) keep the look they show."""
    noop = NoopCb().pack()
    return [
        [b if b.style or b.callback == noop else replace(b, style="danger") for b in row]
        for row in rows
    ]


def to_button(spec: BtnSpec) -> InlineKeyboardButton:
    text = button_text(spec)
    style = None if spec.style == PLAIN else spec.style
    if spec.url:
        return InlineKeyboardButton(
            text=text, url=spec.url, style=style, icon_custom_emoji_id=spec.icon
        )
    if spec.web_app:
        return InlineKeyboardButton(
            text=text,
            web_app=WebAppInfo(url=spec.web_app),
            style=style,
            icon_custom_emoji_id=spec.icon,
        )
    return InlineKeyboardButton(
        text=text,
        callback_data=spec.callback or NoopCb().pack(),
        style=style,
        icon_custom_emoji_id=spec.icon,
    )


def to_markup(rows: Rows) -> InlineKeyboardMarkup | None:
    if not rows:
        return None
    return InlineKeyboardMarkup(inline_keyboard=[[to_button(s) for s in row] for row in rows])


def cb(
    text: str,
    callback: str,
    style: str | None = None,
    icon: str | None = None,
    look: str | None = None,
) -> BtnSpec:
    return BtnSpec(text=text, callback=callback, style=style, icon=icon, look=look)


def nav_row(current: int, total: int, prev_cb: str, next_cb: str) -> list[BtnSpec]:
    return [
        cb("◀️", prev_cb, look="pager_prev"),
        cb(f"{current} / {total}", NoopCb().pack(), look="pager_count"),
        cb("▶️", next_cb, look="pager_next"),
    ]


def main_keyboard(rows: Rows, admin_label: str | None = None) -> ReplyKeyboardMarkup:
    """The menu under the chat: a key for every button of the «main» screen, in its rows.
    An admin gets one more row, for the admin panel."""
    keys = [
        [
            KeyboardButton(text=button_text(s), style=s.style, icon_custom_emoji_id=s.icon)
            for s in row
        ]
        for row in rows
    ]
    if admin_label:
        keys.append([KeyboardButton(text=admin_label, style="danger")])
    return ReplyKeyboardMarkup(keyboard=keys, resize_keyboard=True, is_persistent=True)

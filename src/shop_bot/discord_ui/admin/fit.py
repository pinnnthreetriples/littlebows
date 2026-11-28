"""Telegram's admin screens made to fit a Discord message.

Discord allows five rows of five buttons, never two buttons with one custom_id, and paints a
button gray unless told otherwise. The Telegram panel has longer screens, repeats a button (the
period that is on and «🔄 Обновить» are the same press) and paints everything red."""

import re
from dataclasses import replace

from shop_bot.discord_ui.layout import MAX_ROWS, ROW_WIDTH
from shop_bot.keyboards.callbacks import NoopCb
from shop_bot.services.render import BtnSpec, Rendered, Rows

# Red is kept for what deletes or blocks; the rest of the panel's buttons are plain.
DESTRUCTIVE = re.compile(r"🗑|🚫|Удалить|Заблок|Да, убрать|Да, удалить")


def _style(button: BtnSpec) -> BtnSpec:
    if button.style == "danger" and not DESTRUCTIVE.search(button.text):
        return replace(button, style=None)
    return button


def _no_counters(rows: Rows) -> Rows:
    """«◀️ 2 / 5 ▶️»: the middle button does nothing, so its text moves onto the next one."""
    noop = NoopCb().pack()
    fixed: Rows = []
    for row in rows:
        line: list[BtnSpec] = []
        carry = ""
        for button in row:
            if button.callback == noop:
                carry = button.text
                continue
            line.append(replace(button, text=f"{carry} {button.text}") if carry else button)
            carry = ""
        fixed.append(line)
    return fixed


def _unique(rows: Rows) -> Rows:
    """The second button with an id gets `#2`, the third `#3`: `parse_custom_id` cuts it off."""
    seen: dict[str, int] = {}
    fixed: Rows = []
    for row in rows:
        line = []
        for button in row:
            call = button.callback
            if call is not None:
                seen[call] = seen.get(call, 0) + 1
                if seen[call] > 1:
                    button = replace(button, callback=f"{call}#{seen[call]}")
            line.append(button)
        fixed.append(line)
    return fixed


def _merge_once(rows: Rows) -> bool:
    """Joins the two neighbouring rows with the fewest buttons together, if any pair fits."""
    pairs = [
        (len(rows[n]) + len(rows[n + 1]), n)
        for n in range(len(rows) - 1)
        if len(rows[n]) + len(rows[n + 1]) <= ROW_WIDTH
    ]
    if not pairs:
        return False
    _, at = min(pairs)
    rows[at : at + 2] = [rows[at] + rows[at + 1]]
    return True


def compact(rows: Rows) -> Rows:
    """At most five rows: neighbours are joined while they fit, and when they do not, the
    buttons are laid out five to a row in their order. Beyond twenty-five buttons the rest is
    the work of a screen that was not made for Discord (see lists.py), so it is cut."""
    rows = [row for row in rows if row]
    while len(rows) > MAX_ROWS and _merge_once(rows):
        pass
    if len(rows) > MAX_ROWS:
        flat = [button for row in rows for button in row]
        rows = [flat[at : at + ROW_WIDTH] for at in range(0, len(flat), ROW_WIDTH)]
    return rows


def finalize(screen: Rendered) -> Rendered:
    """The screen as Discord can show it."""
    rows = compact([[_style(b) for b in row] for row in _no_counters(screen.rows)])
    return replace(screen, rows=_unique(rows))

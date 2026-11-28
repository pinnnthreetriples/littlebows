"""A Telegram screen with a button per line, turned into the numbered list Discord can show.

A Discord message holds five rows of five buttons; the Telegram screens of the games, the
notifications and the repeating broadcasts put every item on a button of its own. The lines of
those buttons move into the text and the buttons keep only their numbers (as lists.py does for
the lists written for Discord)."""

from dataclasses import replace

from shop_bot.discord_ui.admin.lists import numbers
from shop_bot.services.render import BtnSpec, Rendered, Rows

PER_PAGE = 20


def is_item(button: BtnSpec, section: str, action: str) -> bool:
    return bool(button.callback) and str(button.callback).startswith(f"a:{section}:{action}:")


def has_items(screen: Rendered, section: str, action: str) -> bool:
    return any(is_item(b, section, action) for row in screen.rows for b in row)


def numbered(screen: Rendered, section: str, action: str, *, head: str = "") -> Rendered:
    """The buttons that open `action` of `section` become numbers, their labels lines of the
    text (under `head`, when given)."""
    picked: list[BtnSpec] = []
    rows: Rows = []
    at: int | None = None
    for row in screen.rows:
        kept = [b for b in row if not is_item(b, section, action)]
        picked += [b for b in row if is_item(b, section, action)]
        if len(kept) < len(row) and at is None:
            at = len(rows)
        if kept:
            rows.append(kept)
    picked = picked[:PER_PAGE]
    lines = "\n".join(f"{n}. {b.text}" for n, b in enumerate(picked, start=1))
    buttons = numbers(1, [str(b.callback) for b in picked])
    rows[at or 0 : at or 0] = buttons
    text = "\n\n".join(part for part in (screen.text, head, lines) if part)
    return replace(screen, text=text, rows=rows)

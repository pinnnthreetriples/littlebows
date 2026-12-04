"""The test widget: «hello», and a probe of what the widget engine can draw.

Only an admin can send either (`/widgettest`); no buyer ever sees them.
"""

import json

from shop_bot.services.widgets import templates

HELLO_HTML = templates.load("hello")
PROBE_HTML = templates.load("probe")
ASK_PREFIX = "hi:"  # the widget only asks for an answer
EDIT_PREFIX = "ed:"  # the widget asks the bot to change its chat_data
CAPTION = "Тест виджета LittleBows"


def reply_to(data: str) -> str:
    """A short answer to any query: the widget shows it as is."""
    return f"привет, получил {data[:24]}"


def counter_of(data: str) -> int:
    """The number after «ed:» (the widget's own counter), 0 when there is none."""
    tail = data.removeprefix(EDIT_PREFIX)
    return int(tail) if tail.isascii() and tail.isdigit() and len(tail) <= 9 else 0


def chat_data(count: int, link: str | None = None) -> str:
    """The widget's per-message state: its counter and, for the payment test, the link."""
    return json.dumps({"n": count, **({"u": link} if link else {})}, separators=(",", ":"))

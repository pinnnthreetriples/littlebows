"""The prototype widget of PR 0: «hello», and a probe of what the widget engine can draw.

Only an admin can send either (`/widgettest`); no buyer ever sees them.
"""

import json
from pathlib import Path

TEMPLATES = Path(__file__).parent / "templates"
HELLO_HTML = (TEMPLATES / "hello.html").read_text(encoding="utf-8")
PROBE_HTML = (TEMPLATES / "probe.html").read_text(encoding="utf-8")
EDIT_PREFIX = "ed:"  # the widget asks the bot to change its chat_data
CAPTION = "Тест виджета LittleBows"


def reply_to(data: str) -> str:
    """A short answer to any query: the widget shows it as is."""
    return f"привет, получил {data[:24]}"


def counter_of(data: str) -> int:
    """The number after «ed:» (the widget's own counter), 0 when there is none."""
    tail = data.removeprefix(EDIT_PREFIX)
    return int(tail) if tail.isascii() and tail.isdigit() else 0


def chat_data(count: int, link: str | None = None) -> str:
    """The widget's per-message state: its counter and, for the payment test, the link."""
    return json.dumps({"n": count, **({"u": link} if link else {})}, separators=(",", ":"))

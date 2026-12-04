"""Widget pages: separate .html files in `templates/`, checked against Telegram's limits."""

import zlib
from pathlib import Path

TEMPLATES = Path(__file__).parent / "templates"
HTML_LIMIT_BYTES = 32768  # sendWidget: the page in UTF-8
ZLIB_LIMIT_BYTES = 4096  # sendWidget: the page after zlib at level 9


def load(name: str) -> str:
    """The text of `templates/<name>.html`."""
    return (TEMPLATES / f"{name}.html").read_text(encoding="utf-8")


def problems(html: str) -> list[str]:
    """What Telegram would refuse in a page; empty when it fits."""
    raw = html.encode()
    found = []
    if not 1 <= len(raw) <= HTML_LIMIT_BYTES:
        found.append(f"html is {len(raw)} bytes, allowed 1..{HTML_LIMIT_BYTES}")
    packed = len(zlib.compress(raw, 9))
    if packed > ZLIB_LIMIT_BYTES:
        found.append(f"html is {packed} bytes after zlib, allowed {ZLIB_LIMIT_BYTES}")
    if "\x00" in html:
        found.append("html has a NUL byte")
    return found

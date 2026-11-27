"""Telegram `Rendered` screen to a Discord message: markdown content and button rows."""

import logging
import re
from dataclasses import dataclass

from shop_bot.discord_ui.markdown import fit, to_markdown
from shop_bot.keyboards.builder import EMOJI  # the one emoji pattern the bot already trusts
from shop_bot.keyboards.callbacks import LangCb, NavCb, SysCb
from shop_bot.services.render import BLANK, EMPTY_TEXT, BtnSpec, Rendered

log = logging.getLogger(__name__)

MAX_CUSTOM_ID = 100
MAX_LABEL = 80
ROW_WIDTH = 5
MAX_ROWS = 5
_STYLES = {"primary": "primary", "success": "success", "danger": "danger"}
_FIRST_EMOJI = re.compile(rf"^{EMOJI}(?:‍{EMOJI})*\s*")


@dataclass(frozen=True)
class DButton:
    label: str
    custom_id: str | None
    url: str | None
    style: str  # primary | secondary | success | danger | link
    emoji: str | None = None


@dataclass(frozen=True)
class DScreen:
    content: str
    rows: list[list[DButton]]


def _label(text: str) -> tuple[str, str | None]:
    label = text.replace(BLANK, "").strip()
    if not label:
        return "•", None
    found = _FIRST_EMOJI.match(label)
    if found and label[found.end() :].strip():
        return label[found.end() :].strip()[:MAX_LABEL], found.group().strip()
    return label[:MAX_LABEL], None


def _button(spec: BtnSpec) -> DButton | None:
    label, emoji = _label(spec.text)
    link = spec.url or spec.web_app
    if link:
        return DButton(label, None, link, "link", emoji)
    if not spec.callback:
        return None
    if len(spec.callback) > MAX_CUSTOM_ID:
        log.warning("discord: button %r dropped, callback is too long", label)
        return None
    style = _STYLES.get(spec.style or "", "secondary")
    return DButton(label, spec.callback, None, style, emoji)


def _rows(rendered: Rendered) -> list[list[DButton]]:
    rows: list[list[DButton]] = []
    for row in rendered.rows:
        buttons = [b for b in map(_button, row) if b is not None]
        rows.extend(buttons[i : i + ROW_WIDTH] for i in range(0, len(buttons), ROW_WIDTH))
    if len(rows) > MAX_ROWS:
        log.warning("discord: %d button rows, keeping the first %d", len(rows), MAX_ROWS)
    return rows[:MAX_ROWS]


def to_discord(rendered: Rendered) -> DScreen:
    markdown = to_markdown(rendered.text, rendered.entities)
    content = fit(markdown.replace(EMPTY_TEXT, "").replace(BLANK, "").strip())
    return DScreen(content or "​", _rows(rendered))


def parse_custom_id(custom_id: str) -> tuple[str, str, int] | None:
    """("nav", key, 0), ("sys", name, arg) or ("lang", code, 0); None for anything else."""
    try:
        return ("nav", NavCb.unpack(custom_id).key, 0)
    except (TypeError, ValueError):
        pass
    try:
        sys = SysCb.unpack(custom_id)
        return ("sys", sys.name, sys.arg)
    except (TypeError, ValueError):
        pass
    try:
        return ("lang", LangCb.unpack(custom_id).code, 0)
    except (TypeError, ValueError):
        return None

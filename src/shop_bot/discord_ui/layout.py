"""Telegram `Rendered` screen to a Discord message: markdown content and button rows."""

import logging
import re
from dataclasses import dataclass, field

from shop_bot.discord_ui.markdown import fit, to_markdown
from shop_bot.keyboards.builder import EMOJI  # the one emoji pattern the bot already trusts
from shop_bot.keyboards.callbacks import AdmCb, EditCb, LangCb, NavCb, SysCb
from shop_bot.services.render import BLANK, EMPTY_TEXT, BtnSpec, Rendered

log = logging.getLogger(__name__)

MAX_CUSTOM_ID = 100
MAX_LABEL = 80
MAX_CONTENT = 2000
MAX_DESCRIPTION = 4096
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
    # A long or photo screen is an embed: its text rides here and `content` stays empty.
    description: str | None = None
    photo: str | None = None  # a Telegram file_id, see photos.py
    upload: bytes | None = field(default=None, repr=False)  # a picture the bot drew itself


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
    text = markdown.replace(EMPTY_TEXT, "").replace(BLANK, "").strip()
    media = rendered.media
    upload = media.upload if media and media.kind == "photo" else None
    if rendered.photo or upload or len(text) > MAX_CONTENT:
        description = fit(text, MAX_DESCRIPTION) or "​"
        return DScreen("", _rows(rendered), description, rendered.photo, upload)
    return DScreen(text or "​", _rows(rendered))


def _pending_lang(custom_id: str) -> tuple[str, str, int] | None:
    """lp:<code>:<kind>:<name>:<arg> is a language pick that opens <kind> <name> afterwards."""
    parts = custom_id.split(":", 3)
    if len(parts) != 4 or parts[0] != "lp" or parts[2] not in ("nav", "sys"):
        return None
    name, _, arg = parts[3].rpartition(":")
    if not name or not arg.lstrip("-").isdigit():
        return None
    return ("lang", f"{parts[1]}|{parts[2]}|{name}", int(arg))


def _admin_id(custom_id: str) -> str | None:
    """An admin panel button (`a:section:action:id:page:value`, or `e:…` of the screen editor:
    the Telegram callbacks): the panel makes ids unique inside a message with a `#n` tail,
    which is cut off here."""
    packed = custom_id.partition("#")[0]
    for kind in (AdmCb, EditCb):
        try:
            kind.unpack(packed)
        except (TypeError, ValueError):
            continue
        return packed
    return None


def parse_custom_id(custom_id: str) -> tuple[str, str, int] | None:
    """("nav", key, 0), ("sys", name, arg), ("adm", packed AdmCb, 0) or ("lang", code, 0); None
    for anything else.
    A language pick that remembers a screen is ("lang", "code|kind|name", arg)."""
    pending = _pending_lang(custom_id)
    if pending is not None:
        return pending
    admin = _admin_id(custom_id)
    if admin is not None:
        return ("adm", admin, 0)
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

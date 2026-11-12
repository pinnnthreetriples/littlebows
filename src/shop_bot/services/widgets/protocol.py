"""What a widget and the bot say to each other (docs/VIDEO_WIDGET_SPEC.md, section 10).

A request is a short ASCII command, `v1:<action>[:<arg>...]`, and everything in it is untrusted:
the grammar is strict and anything else is refused. An answer is one JSON object, at most
`ANSWER_LIMIT` bytes: either a state of the card or a bare `code`."""

import json
import re
from dataclasses import dataclass
from typing import Any

from shop_bot.services.widgets.api import code_answer as refuse

VERSION = 1
ANSWER_LIMIT = 950  # the platform takes 1024; the rest is a margin
REQUEST_LIMIT = 64
NONCE = r"[a-z0-9]{4,12}"
INT = r"\d{1,9}"
GRAMMAR = re.compile(  # ASCII only: \d would also take the digits of other scripts
    rf"v{VERSION}:(?:g:{INT}|s:{INT}:{INT}|c:{INT}:{INT}:{INT}:{NONCE}|f:{INT}:{INT}:{NONCE}|[omn])",
    re.ASCII,
)
CODES = (
    "ok",
    "stale",
    "quote_changed",
    "busy",
    "closed",
    "unavailable",
    "payment_unavailable",
    "invalid",
    "forbidden",
    "retry",
)


@dataclass(frozen=True)
class Command:
    action: (
        str  # g refresh, s set the count, c buy, f get free, o classic screen, m menu, n new card
    )
    rev: int = 0
    count: int = 0
    total: int = 0
    nonce: str = ""


def parse(data: str) -> Command | None:
    """The command a request carries, or None when it is not exactly one of ours."""
    if len(data.encode()) > REQUEST_LIMIT or not GRAMMAR.fullmatch(data):
        return None
    _, action, *rest = data.split(":")
    if action in ("c", "f"):
        rest, nonce = rest[:-1], rest[-1]
    else:
        nonce = ""
    numbers = [int(part) for part in rest]
    rev = numbers[0] if numbers else 0
    count = numbers[1] if len(numbers) > 1 else 0
    total = numbers[2] if len(numbers) > 2 else 0
    return Command(action=action, rev=rev, count=count, total=total, nonce=nonce)


def answer(state: dict[str, Any], code: str = "ok") -> str:
    """The envelope of a state; `code` rides along when it is not plain «ok» (stale, quote_changed)."""
    body: dict[str, Any] = {"v": VERSION, **state}
    if code != "ok":
        body["code"] = code
    text = _dump(body)
    if len(text.encode()) > ANSWER_LIMIT:
        text = _dump({k: v for k, v in body.items() if k not in ("m", "u")})
    if len(text.encode()) > ANSWER_LIMIT:
        return refuse("retry")
    return text


def _dump(body: dict[str, Any]) -> str:
    return json.dumps(body, separators=(",", ":"), ensure_ascii=False)

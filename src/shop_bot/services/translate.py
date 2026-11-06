"""Machine translation of texts through MyMemory (free, no key; an email raises the
daily limit from 5 000 to 50 000 characters). The engine is this module only: another
service replaces `request_mymemory` without touching the callers."""

import html
import logging
from typing import Any

import httpx

logger = logging.getLogger(__name__)

CHUNK = 450  # the API takes at most 500 bytes per request
TIMEOUT = 15.0


class TranslateError(Exception):
    pass


def split_text(text: str) -> list[str]:
    """Pieces of at most CHUNK characters; blank lines stay as they are, long lines break at spaces."""
    pieces: list[str] = []
    for line in text.split("\n"):
        while len(line) > CHUNK:
            cut = line.rfind(" ", 0, CHUNK)
            cut = cut if cut > 0 else CHUNK
            pieces.append(line[:cut])
            line = line[cut:].lstrip(" ")
        pieces.append(line)
    return pieces


async def request_mymemory(
    client: httpx.AsyncClient, text: str, source: str, target: str, email: str | None
) -> str:
    params: dict[str, Any] = {"q": text, "langpair": f"{source}|{target}"}
    if email:
        params["de"] = email
    try:
        resp = await client.get("get", params=params)
        body = resp.json()
        status = int(body["responseStatus"])
        translated = body["responseData"]["translatedText"]
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
        raise TranslateError(f"MyMemory unreachable: {type(error).__name__}") from error
    if status != 200 or not isinstance(translated, str) or "MYMEMORY WARNING" in translated:
        raise TranslateError(f"MyMemory refused: {status}")
    return html.unescape(translated)


_request = request_mymemory  # the one call tests replace


async def translate(
    client: httpx.AsyncClient, text: str, source: str, target: str, email: str | None = None
) -> str:
    out = []
    for piece in split_text(text):
        out.append(await _request(client, piece, source, target, email) if piece.strip() else piece)
    return "\n".join(out)

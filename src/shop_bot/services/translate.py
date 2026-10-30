"""Machine translation of product texts through MyMemory (free, no key; an email raises the
daily limit from 5 000 to 50 000 characters). The engine is this module only: another
service replaces `request_mymemory` without touching the callers."""

import asyncio
import html
import logging
from typing import Any

import httpx

from shop_bot.services.i18n import BASE, LANGS, PRODUCT_PARTS, set_auto_product_text

logger = logging.getLogger(__name__)

CHUNK = 450  # the API takes at most 500 bytes per request
PARALLEL = 4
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


async def fill_translations(
    product: Any, part: str, source: str, api_base: str, email: str | None
) -> tuple[int, int]:
    """Translates the product's `part` ("name" / "desc") from `source` into every other
    language the admin has not written by hand. Returns (done, wanted); `api_base` is MyMemory's address."""
    text_key, _ = PRODUCT_PARTS[part]
    own = (product.texts or {}).get(source) or {}
    text = getattr(product, text_key) if source == BASE else own.get(text_key, "")
    targets = [code for code in LANGS if code not in (source, BASE)]
    if not text.strip() or not api_base:
        return 0, 0
    # Telegram's limits: a button label, a photo caption, a plain message.
    limit = 64 if part == "name" else 1024 if product.photo_file_id else 4096
    gate = asyncio.Semaphore(PARALLEL)

    async def one(client: httpx.AsyncClient, code: str) -> tuple[str, str | None]:
        async with gate:
            try:
                return code, await translate(client, text, source, code, email)
            except TranslateError as error:
                logger.warning("Translation %s->%s skipped: %s", source, code, error)
                return code, None

    async with httpx.AsyncClient(base_url=api_base, timeout=TIMEOUT) as client:
        results = await asyncio.gather(*(one(client, code) for code in targets))
    # Applied after all requests: the product is only touched here, in one task.
    done = sum(
        1
        for code, translated in results
        if translated and set_auto_product_text(product, code, part, translated[:limit])
    )
    return done, len(targets)

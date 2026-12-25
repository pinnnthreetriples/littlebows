"""Machine translation of the owner's Russian texts through MyMemory (free, no key; an email
raises the daily limit from 5 000 to 50 000 characters).

Every feature that stores a text written by the owner calls ONE helper:

    translated = await translate.translate_all(text, entities, config=config)
    # {"de": {"text": "...", "entities": [...]}, "fr": {...}, ...} for every language of
    # i18n.LANGS but Russian; a language that failed is missing from the result. When nothing at
    # all could be translated it raises TranslateError (QuotaError: the daily limit is spent).

`entities` are Telegram message entities as dicts (offsets in UTF-16 units); bold, links and
premium emoji keep their place in the translation and `{placeholders}` stay untouched. Plain
strings (a button label, a tariff name) pass `entities=None` and read only ["text"]. Storing the
result and keeping the owner's own corrections is `services/auto_translate.py`; the building
blocks for it, `source_hash` (i18n) and `spawn`, are here and there.

The engine is this module only: another service replaces `request_mymemory` without touching
the callers."""

import asyncio
import html
import logging
import unicodedata
from collections.abc import Coroutine
from typing import Any

import httpx

from shop_bot.config import Settings
from shop_bot.services.i18n import BASE, LANGS
from shop_bot.services.translate_tags import (
    Entity,
    TagsLost,
    emoji_again,
    mark_text,
    moved,
    unmark_text,
)

logger = logging.getLogger(__name__)

CHUNK = 450  # UTF-8 bytes per request: the API takes at most 500
TIMEOUT = 8.0
RETRY_PAUSE = 1.0
PARALLEL = 4  # languages translated at the same time
CACHE_SIZE = 3000

Piece = tuple[str, str]  # a part of the text and what follows it in the original

_tasks: set[asyncio.Task] = set()
_cache: dict[tuple[str, str], str] = {}


class TranslateError(Exception):
    pass


class QuotaError(TranslateError):
    """The free daily limit is used up: more requests today are pointless."""


def clear_cache() -> None:
    _cache.clear()


def spawn(job: Coroutine[Any, Any, Any]) -> None:
    """Runs `job` in the background; a failure is logged and never reaches the caller."""

    async def guarded() -> None:
        try:
            await job
        except Exception as error:
            logger.exception("Background translation failed: %s", error)

    task = asyncio.create_task(guarded())
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


async def drain() -> None:
    """Waits for the running background jobs: shutdown and tests."""
    while _tasks:
        await asyncio.wait(_tasks)  # gather would spin: it does not yield for ended tasks


def _size(text: str) -> int:
    return len(text.encode())


def _cut(line: str, limit: int) -> list[str]:
    """Parts of a long line: at spaces when there are any, else at any character."""
    parts = []
    while _size(line) > limit:
        fit = min(len(line), limit)
        while _size(line[:fit]) > limit:
            fit -= 1
        cut = line.rfind(" ", 0, fit + 1)
        cut = cut if cut > 0 else fit
        parts.append(line[:cut])
        line = line[cut:].lstrip(" ")
    return [*parts, line]


def split_text(text: str, limit: int = CHUNK) -> list[Piece]:
    """Pieces of at most `limit` bytes, each with the separator that follows it ("\\n" or " ").
    Short lines travel together, blank lines are pieces of their own (never sent)."""
    out: list[Piece] = []
    buf: list[str] = []

    def flush(sep: str) -> None:
        if buf:
            out.append(("\n".join(buf), sep))
            buf.clear()

    lines = text.split("\n")
    for number, line in enumerate(lines):
        end = "" if number == len(lines) - 1 else "\n"
        if not line.strip():
            flush("\n")
            out.append((line, end))
            continue
        if buf and _size("\n".join([*buf, line])) > limit:
            flush("\n")
        *heads, line = _cut(line, limit) if _size(line) > limit else [line]
        if heads:
            flush("\n")
            out += [(head, " ") for head in heads]
        buf.append(line)
    flush("")
    return out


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
    if status == 429 or (isinstance(translated, str) and "MYMEMORY WARNING" in translated):
        raise QuotaError("MyMemory daily limit is spent")
    if status != 200 or not isinstance(translated, str):
        raise TranslateError(f"MyMemory refused: {status}")
    return html.unescape(translated)


_request = request_mymemory  # the one call tests replace


async def _piece(
    client: httpx.AsyncClient, text: str, source: str, target: str, email: str | None
) -> str:
    """One request; a network fault or a refusal is tried once more, the spent quota is not."""
    key = (text, target)
    if source == BASE and key in _cache:
        return _cache[key]
    for attempt in (1, 2):
        try:
            out = await _request(client, text, source, target, email)
            break
        except QuotaError:
            raise
        except TranslateError:
            if attempt == 2:
                raise
            await asyncio.sleep(RETRY_PAUSE)
    if len(_cache) >= CACHE_SIZE:
        _cache.clear()
    _cache[key] = out
    return out


async def translate(
    client: httpx.AsyncClient, text: str, source: str, target: str, email: str | None = None
) -> str:
    out = []
    for piece, sep in split_text(text):
        out.append(await _piece(client, piece, source, target, email) if piece.strip() else piece)
        out.append(sep)
    return "".join(out)


async def _one_language(
    client: httpx.AsyncClient, text: str, entities: list[Entity], target: str, email: str | None
) -> dict[str, Any]:
    marked, slots, ids = mark_text(text, entities, bounds=bool(entities))
    translated = await translate(client, marked, BASE, target, email)
    try:
        out, places = unmark_text(translated, slots)
    except TagsLost:
        # The formatting tags did not survive: translate with the `{placeholders}` only and keep
        # just the premium emoji, found again by themselves in the translation.
        marked, slots, _ = mark_text(text, entities, bounds=False)
        out, _ = unmark_text(await translate(client, marked, BASE, target, email), slots)
        return {"text": out, "entities": emoji_again(text, entities, out)}
    return {"text": out, "entities": moved(entities, ids, places)}


def _decor(char: str) -> bool:
    """An emoji, a symbol or a space: the engine drops or moves these, so they are not sent."""
    return char.isspace() or unicodedata.category(char)[0] in "SM" or char in "‍️"


def _edges(text: str) -> tuple[str, str, str]:
    """`text` as (the emoji and spaces before the words, the words, the ones after them)."""
    start, end = 0, len(text)
    while start < end and _decor(text[start]):
        start += 1
    while end > start and _decor(text[end - 1]):
        end -= 1
    return text[:start], text[start:end], text[end:]


async def translate_all(
    text: str,
    entities: list[Entity] | None = None,
    *,
    config: Settings,
    langs: list[str] | None = None,
) -> dict[str, dict[str, Any]]:
    """`text` (Russian) with its entities in every language of `langs` (default: all but
    Russian). See the module docstring."""
    targets = [lang for lang in (langs or LANGS) if lang != BASE and lang in LANGS]
    raw = [dict(e) for e in entities or []]
    if not any(char.isalpha() for char in text):  # nothing to translate: digits, emoji, blank
        return {lang: {"text": text, "entities": raw} for lang in targets}
    if not config.auto_translate:
        return {}
    sem = asyncio.Semaphore(PARALLEL)
    base = config.mymemory_api_base.rstrip("/") + "/"

    # A plain label («🎬 Купить видео», «Папка📁»): its emoji stay where the owner put them.
    head, core, tail = _edges(text) if not raw else ("", text, "")

    async def one(client: httpx.AsyncClient, lang: str) -> dict[str, Any]:
        async with sem:
            done = await _one_language(client, core, raw, lang, config.mymemory_email)
        return {**done, "text": head + done["text"].strip() + tail} if head or tail else done

    async with httpx.AsyncClient(base_url=base, timeout=TIMEOUT) as client:
        outcomes = await asyncio.gather(
            *(one(client, lang) for lang in targets), return_exceptions=True
        )
    done: dict[str, dict[str, Any]] = {}
    errors: list[BaseException] = []
    for lang, outcome in zip(targets, outcomes, strict=True):
        if isinstance(outcome, BaseException):
            errors.append(outcome)
            logger.warning("No %s translation: %s", lang, outcome)
        else:
            done[lang] = outcome
    if errors and not done:
        raise next((e for e in errors if isinstance(e, QuotaError)), TranslateError(str(errors[0])))
    return done

"""«Купили за месяц» and «В наличии» on the regular videos screen.

«В наличии» is a number the owner types in. «Купили за месяц» starts each calendar month from the
owner's starting number (`video_bought_month`) and, when a daily increment (`video_bought_daily`) is
set, grows deterministically throughout each day in the shop's time zone and resets on the 1st at
00:00. The screen's own text holds {bought} and {stock}; a line whose number is not set is left out
whole, so the buyer never sees an empty value."""

import hashlib
import re
from datetime import datetime
from zoneinfo import ZoneInfo

from aiogram.types import MessageEntity

from shop_bot.repos.uow import Uow
from shop_bot.services.entities import load_entities, utf16_len
from shop_bot.services.i18n import screen_body

SCREEN = "videos_regular"
# Placeholder in the screen text -> the setting with its number ("" while not set).
KEYS = {"bought": "video_bought_month", "stock": "video_in_stock"}
DAILY_KEY = "video_bought_daily"
MAX_DIGITS = 9
DEFAULT_TZ = ZoneInfo("Europe/Moscow")
SECONDS_PER_DAY = 86_400
EVENT_LIMIT = 200
PLACEHOLDER = re.compile(r"\{(bought|stock)\}")
DAILY_RE = re.compile(rf"(\d{{1,{MAX_DIGITS}}})(?:\s*[-–—]\s*(\d{{1,{MAX_DIGITS}}}))?", re.ASCII)
Body = tuple[str, list[MessageEntity]]
Edit = tuple[int, int, str]  # (start, end, replacement) in the text, in characters
Daily = tuple[int, int]


def shown(value: str) -> str:
    """1240 -> «1 240»; "" stays ""."""
    return f"{int(value):,}".replace(",", " ") if value.isascii() and value.isdecimal() else ""


def parse_daily(raw: str) -> Daily | None:
    """Parses «6-10» / «8» -> (low, high), or None when empty / invalid."""
    match = DAILY_RE.fullmatch(raw.strip())
    if match is None:
        return None
    low = int(match.group(1))
    high = int(match.group(2)) if match.group(2) is not None else low
    return (low, high) if low <= high else None


def canonical_daily(raw: str) -> str:
    """Validates admin input for daily growth: «-» -> "", «6 – 10» -> "6-10", «8» -> "8"."""
    text = raw.strip()
    if text == "-":
        return ""
    parsed = parse_daily(text)
    if parsed is None:
        raise ValueError("invalid daily growth")
    low, high = parsed
    return f"{low}-{high}" if low < high else str(low)


def format_daily(raw: str) -> str:
    """«6-10» -> «6–10», «1000-2500» -> «1 000–2 500», «8» -> «8», "" -> ""."""
    parsed = parse_daily(raw)
    if parsed is None:
        return ""
    low, high = parsed
    return f"{shown(str(low))}–{shown(str(high))}" if low < high else shown(str(low))


def _pick(tag: str, low: int, high: int) -> int:
    if low >= high:
        return low
    digest = hashlib.blake2b(tag.encode(), digest_size=8).digest()
    return low + int.from_bytes(digest, "big") % (high - low + 1)


def _today_part(prefix: str, quota: int, seconds: int) -> int:
    if quota <= 0 or seconds <= 0:
        return 0
    if quota <= EVENT_LIMIT:
        return sum(
            1 for i in range(quota) if _pick(f"{prefix}:{i}", 1, SECONDS_PER_DAY - 1) <= seconds
        )
    return (quota * seconds) // SECONDS_PER_DAY


def bought_for(start: int, daily: Daily | None, now: datetime) -> int:
    """Current «Купили за месяц» value at local shop time `now`."""
    if daily is None or daily == (0, 0):
        return start
    low, high = daily
    total = start
    for day in range(1, now.day):
        total += _pick(f"video_bought:{now.year}-{now.month:02d}-{day:02d}:q", low, high)
    prefix = f"video_bought:{now.year}-{now.month:02d}-{now.day:02d}"
    quota = _pick(f"{prefix}:q", low, high)
    seconds = now.hour * 3600 + now.minute * 60 + now.second
    return total + _today_part(prefix, quota, seconds)


def _edits(text: str, values: dict[str, str], pattern: re.Pattern[str]) -> list[Edit]:
    edits: list[Edit] = []
    start = 0
    for line in text.splitlines(keepends=True):
        found = list(pattern.finditer(line))
        if any(not values.get(m.group(1)) for m in found):
            ends_text = not line.endswith("\n") and start > 0
            edits.append((start - 1 if ends_text else start, start + len(line), ""))
        else:
            edits += [(start + m.start(), start + m.end(), values[m.group(1)]) for m in found]
        start += len(line)
    return edits


def _moved(position: int, edits: list[tuple[int, int, int]]) -> int:
    """Where a UTF-16 position of the source lands; one inside a cut piece goes to its start."""
    moved = position
    for start, end, size in edits:
        if position >= end:
            moved += size - (end - start)
        elif position > start:
            moved -= position - start
    return moved


def fill(
    text: str,
    entities: list[MessageEntity],
    values: dict[str, str],
    pattern: re.Pattern[str] = PLACEHOLDER,
) -> Body:
    """The numbers put in, the lines without a number cut out; the formatting moves along.
    `pattern` finds a screen's own placeholders: its first group is the key in `values`."""
    return _fill_with_marks(text, entities, values, pattern, code_values=False)


def _fill_with_marks(
    text: str,
    entities: list[MessageEntity],
    values: dict[str, str],
    pattern: re.Pattern[str],
    *,
    code_values: bool,
) -> Body:
    edits = _edits(text, values, pattern)
    out, last, units, added = "", 0, [], []
    for start, end, value in edits:
        out += text[last:start]
        if code_values and value:
            added.append(MessageEntity(type="code", offset=utf16_len(out), length=utf16_len(value)))
        out += value
        units.append((utf16_len(text[:start]), utf16_len(text[:end]), utf16_len(value)))
        last = end
    out += text[last:]
    kept = []
    for entity in entities:
        begin = _moved(entity.offset, units)
        finish = _moved(entity.offset + entity.length, units)
        if finish > begin:
            kept.append(entity.model_copy(update={"offset": begin, "length": finish - begin}))
    return out, kept + added


def _slice_entities(entities: list[MessageEntity], start: int, end: int) -> list[MessageEntity]:
    found = []
    for entity in entities:
        begin = max(entity.offset, start)
        finish = min(entity.offset + entity.length, end)
        if finish > begin:
            found.append(
                entity.model_copy(update={"offset": begin - start, "length": finish - begin})
            )
    return found


def _bold_labels(text: str, entities: list[MessageEntity]) -> list[MessageEntity]:
    """Bolds each «Label:» up to its colon in the first paragraph (stats lines)."""
    block = text.split("\n\n", 1)[0]
    seen = {(e.type, e.offset, e.length) for e in entities}
    added: list[MessageEntity] = []
    pos = 0
    for line in block.splitlines(keepends=True):
        colon = line.find(":")
        if colon > 0:
            span = (utf16_len(block[:pos]), utf16_len(line[: colon + 1]))
            if ("bold", *span) not in seen:
                added.append(MessageEntity(type="bold", offset=span[0], length=span[1]))
        pos += len(line)
    return entities + added


def split_counts(
    text: str, entities: list[MessageEntity], values: dict[str, str]
) -> tuple[Body, Body]:
    """Splits the stats paragraph out of the screen body into a separate tail so rich messages show
    it outside the quote, with bold «Label:» prefixes and monospace (`code`) numbers."""
    found = PLACEHOLDER.search(text)
    if found is None:
        return (text, entities), ("", [])
    split_at = text.rfind("\n\n", 0, found.start())
    if split_at < 0:
        head_text, head_entities = "", []
        rest_text, rest_entities = text, entities
    else:
        head_text = text[:split_at]
        rest_start = split_at + 2
        head_entities = _slice_entities(entities, 0, utf16_len(head_text))
        rest_text = text[rest_start:]
        rest_entities = _slice_entities(entities, utf16_len(text[:rest_start]), utf16_len(text))
    tail_text, tail_entities = _fill_with_marks(
        rest_text, rest_entities, values, PLACEHOLDER, code_values=True
    )
    tail_entities = _bold_labels(tail_text, tail_entities)
    return (head_text, head_entities), (tail_text, tail_entities)


def _local_now(tz: ZoneInfo, now: datetime | None) -> datetime:
    if now is None:
        return datetime.now(tz)
    return now.astimezone(tz) if now.tzinfo is not None else now


async def values(
    uow: Uow, tz: ZoneInfo = DEFAULT_TZ, now: datetime | None = None
) -> dict[str, str]:
    start_raw = await uow.settings.get(KEYS["bought"], fresh=True)
    daily_raw = await uow.settings.get(DAILY_KEY, fresh=True)
    stock_raw = await uow.settings.get(KEYS["stock"], fresh=True)
    if start_raw.isascii() and start_raw.isdecimal():
        current = bought_for(int(start_raw), parse_daily(daily_raw), _local_now(tz, now))
        bought = shown(str(current))
    else:
        bought = ""
    return {"bought": bought, "stock": shown(stock_raw)}


async def regular_body(
    uow: Uow, tz: ZoneInfo = DEFAULT_TZ, now: datetime | None = None
) -> Body | None:
    """The text of the regular videos screen in the current language with the numbers in."""
    screen = await uow.screens.get(SCREEN)
    if screen is None:
        return None
    text, raw = screen_body(screen)
    return fill(text, load_entities(raw), await values(uow, tz=tz, now=now))


async def regular_parts(
    uow: Uow, tz: ZoneInfo = DEFAULT_TZ, now: datetime | None = None
) -> tuple[Body, Body] | None:
    """(body, tail) of the regular videos screen: description in body, bold/code stats in tail."""
    screen = await uow.screens.get(SCREEN)
    if screen is None:
        return None
    text, raw = screen_body(screen)
    return split_counts(text, load_entities(raw), await values(uow, tz=tz, now=now))

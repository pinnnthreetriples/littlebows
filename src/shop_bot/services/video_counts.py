"""«Купили сегодня», «Купили за месяц» and «В наличии» on the regular videos screen: numbers the
owner types in the admin (nothing counts them). The screen's own text may hold {today}, {bought}
and {stock}; a line whose number is not set is left out whole, so the buyer never sees a zero or
an empty value. The same numbers are on the screen's picture (services/video_card.py)."""

import re

from aiogram.types import MessageEntity

from shop_bot.repos.uow import Uow
from shop_bot.services.entities import load_entities, utf16_len
from shop_bot.services.i18n import screen_body

SCREEN = "videos_regular"
# Placeholder in the screen text -> the setting with its number ("" while not set).
KEYS = {"today": "video_bought_today", "bought": "video_bought_month", "stock": "video_in_stock"}
PLACEHOLDER = re.compile(r"\{(today|bought|stock)\}")
Body = tuple[str, list[MessageEntity]]
Edit = tuple[int, int, str]  # (start, end, replacement) in the text, in characters


def shown(value: str) -> str:
    """1240 -> «1 240»; "" stays ""."""
    return f"{int(value):,}".replace(",", " ") if value.isdigit() else ""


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
    edits = _edits(text, values, pattern)
    out, last, units = "", 0, []
    for start, end, value in edits:
        out += text[last:start] + value
        units.append((utf16_len(text[:start]), utf16_len(text[:end]), utf16_len(value)))
        last = end
    out += text[last:]
    kept = []
    for entity in entities:
        begin = _moved(entity.offset, units)
        finish = _moved(entity.offset + entity.length, units)
        if finish > begin:
            kept.append(entity.model_copy(update={"offset": begin, "length": finish - begin}))
    return out, kept


async def values(uow: Uow) -> dict[str, str]:
    return {name: shown(await uow.settings.get(key, fresh=True)) for name, key in KEYS.items()}


async def regular_body(uow: Uow) -> Body | None:
    """The text of the regular videos screen in the current language with the numbers in."""
    screen = await uow.screens.get(SCREEN)
    if screen is None:
        return None
    text, raw = screen_body(screen)
    return fill(text, load_entities(raw), await values(uow))

"""Formatting that has to survive a machine translation: `{placeholders}` and the places where
a Telegram entity (bold, link, premium emoji) starts or ends become tags <xN/>, which the
engine leaves where they are; after the translation the entities are put back between them."""

import re
from typing import Any

from shop_bot.services.entities import utf16_len

Entity = dict[str, Any]
TOKEN = re.compile(r"<\s*x\s*(\d+)\s*/\s*>")  # the engine may add spaces inside a tag
PLACEHOLDER = re.compile(r"\{[A-Za-z_]\w*\}")


class TagsLost(ValueError):
    pass


def mark_text(
    text: str, entities: list[Entity], *, bounds: bool
) -> tuple[str, dict[int, str], dict[int, int]]:
    """The text for the engine: `{placeholders}` and (with `bounds`) the places where an entity
    starts or ends become tags <xN/>, which the engine leaves where they are.
    Returns the text, the placeholder each tag stands for ("" for a boundary) and the tag
    number of every boundary (by its UTF-16 place in the source)."""
    units = text.encode("utf-16-le")
    total = len(units) // 2
    spots = {e["offset"] for e in entities} | {e["offset"] + e["length"] for e in entities}
    points = sorted(p for p in spots if 0 <= p <= total) if bounds else []
    slots: dict[int, str] = {}
    ids: dict[int, int] = {}

    def tag(value: str) -> str:
        slots[len(slots)] = value
        return f"<x{len(slots) - 1}/>"

    def plain(start: int, end: int) -> str:
        chunk = units[start * 2 : end * 2].decode("utf-16-le", "ignore")
        return PLACEHOLDER.sub(lambda m: tag(m.group()), chunk)

    out, position = [], 0
    for point in points:
        out.append(plain(position, point))
        ids[point] = len(slots)
        out.append(tag(""))
        position = point
    out.append(plain(position, total))
    return "".join(out), slots, ids


def unmark_text(translated: str, slots: dict[int, str]) -> tuple[str, dict[int, int]]:
    """The text with the tags taken out and the UTF-16 place of every boundary tag.
    Raises TagsLost when a tag was lost, doubled or invented."""
    found = [int(m.group(1)) for m in TOKEN.finditer(translated)]
    if sorted(found) != sorted(slots):
        raise TagsLost("the engine broke the formatting tags")
    out, places, last = "", {}, 0
    for m in TOKEN.finditer(translated):
        out += translated[last : m.start()]
        number = int(m.group(1))
        if slots[number]:
            out += slots[number]
        else:
            places[number] = utf16_len(out)
        last = m.end()
    return out + translated[last:], places


def moved(entities: list[Entity], ids: dict[int, int], places: dict[int, int]) -> list[Entity]:
    """Entities of the translation: each spans from its start tag to its end tag."""
    out = []
    for e in entities:
        start, end = ids.get(e["offset"]), ids.get(e["offset"] + e["length"])
        if start in places and end in places and places[end] > places[start]:
            out.append({**e, "offset": places[start], "length": places[end] - places[start]})
    return out


def emoji_again(text: str, entities: list[Entity], translated: str) -> list[Entity]:
    """Premium emoji of a translation whose tags were lost: the n-th ❤ of the source is the
    n-th ❤ of the translation, when it has as many."""
    units = text.encode("utf-16-le")
    seen: dict[str, int] = {}
    out = []
    for e in entities:
        if e.get("type") != "custom_emoji":
            continue
        char = units[e["offset"] * 2 : (e["offset"] + e["length"]) * 2].decode(
            "utf-16-le", "ignore"
        )
        nth, seen[char] = seen.get(char, 0), seen.get(char, 0) + 1
        index = -1
        for _ in range(nth + 1):
            index = translated.find(char, index + 1)
        if char and index >= 0:
            out.append({**e, "offset": utf16_len(translated[:index])})
    return out

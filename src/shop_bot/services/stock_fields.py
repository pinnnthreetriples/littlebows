"""Field templates for stock lines like «+7900…:login:pass»: labels with premium emoji, values as code."""

from aiogram.types import MessageEntity

from shop_bot.services.entities import (
    custom_emoji_entities,
    join_lines,
    load_entities,
    shift_entities,
    utf16_len,
)

SEPARATOR = ":"
MAX_REJECTED_SHOWN = 10
Rendered = tuple[str, list[MessageEntity]]


def _inside(entity: MessageEntity, start: int, end: int) -> bool:
    return entity.offset >= start and entity.offset + entity.length <= end


def parse_template(text: str, entities: list[MessageEntity] | None) -> list[dict]:
    """One field per non-empty line; the leading spaces stay so the emoji offsets are valid."""
    emoji = [e for e in entities or [] if e.type == "custom_emoji"]
    fields, start = [], 0
    for raw in text.split("\n"):
        line = raw.rstrip()
        end = start + utf16_len(line)
        if line.strip():
            inside = [e.model_copy(update={"offset": e.offset - start}) for e in emoji]
            kept = [e for e in inside if 0 <= e.offset and e.offset + e.length <= end - start]
            fields.append({"name": line, "entities": custom_emoji_entities(kept)})
        start += utf16_len(raw) + 1
    return fields


def split_unit(content: str, fields: list[dict]) -> list[str] | None:
    parts = content.split(SEPARATOR)
    return parts if len(parts) == len(fields) else None


def _code(offset: int, value: str) -> list[MessageEntity]:
    if not value:
        return []
    return [MessageEntity(type="code", offset=offset, length=utf16_len(value))]


def _field_line(field: dict, value: str) -> Rendered:
    name = str(field["name"])
    text = f"{name}{SEPARATOR} {value}"
    entities = load_entities(field.get("entities")) + _code(utf16_len(name) + 2, value)
    return text, entities


def render_unit(number: int, fields: list[dict], content: str) -> Rendered:
    """«Товар N» with a line per field; a line that does not fit the template is shown whole."""
    title = (f"Товар {number}", [])
    parts = split_unit(content, fields) if fields else None
    if parts is None:
        return join_lines([title, (content, _code(0, content))])
    return join_lines([title, *(_field_line(f, v) for f, v in zip(fields, parts, strict=True))])


def render_units(fields: list[dict], contents: list[str]) -> Rendered:
    """Units numbered from 1 and separated by a blank line."""
    blocks: list[Rendered] = []
    for number, content in enumerate(contents, 1):
        if number > 1:
            blocks.append(("", []))
        blocks.append(render_unit(number, fields, content))
    return join_lines(blocks)


def numbered_template(fields: list[dict]) -> Rendered:
    """The template as «1. <emoji> Название» lines."""
    lines = [
        (f"{number}. {f['name']}", shift_entities(f.get("entities"), utf16_len(f"{number}. ")))
        for number, f in enumerate(fields, 1)
    ]
    return join_lines(lines)


def template_text(fields: list[dict]) -> Rendered:
    """The template as it is typed, one label per line."""
    return join_lines([(str(f["name"]), load_entities(f.get("entities"))) for f in fields])


def check_lines(numbered: list[tuple[int, str]], fields: list[dict]) -> tuple[list[str], list[int]]:
    """Lines that fit the template and the upload line numbers of those that do not."""
    if not fields:
        return [line for _, line in numbered], []
    fits = [(number, line, split_unit(line, fields) is not None) for number, line in numbered]
    return [line for _, line, ok in fits if ok], [number for number, _, ok in fits if not ok]


def rejected_report(rejected: list[int], parts: int) -> str:
    if not rejected:
        return ""
    shown = ", ".join(f"№{number}" for number in rejected[:MAX_REJECTED_SHOWN])
    more = len(rejected) - MAX_REJECTED_SHOWN
    tail = f" и ещё {more}" if more > 0 else ""
    return f"Не добавлены строки, где частей через «{SEPARATOR}» не {parts}: {shown}{tail}."

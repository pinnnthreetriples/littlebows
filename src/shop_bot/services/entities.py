from aiogram.types import Message, MessageEntity


def utf16_len(text: str) -> int:
    return len(text.encode("utf-16-le")) // 2


def dump_entities(entities: list[MessageEntity] | None) -> list[dict]:
    return [e.model_dump(exclude_none=True, mode="json") for e in entities or []]


def load_entities(raw: list[dict] | None) -> list[MessageEntity]:
    return [MessageEntity.model_validate(item) for item in raw or []]


def first_custom_emoji_id(entities: list[MessageEntity] | None) -> str | None:
    for entity in entities or []:
        if entity.type == "custom_emoji" and entity.custom_emoji_id:
            return entity.custom_emoji_id
    return None


def prepend_plain(
    head: str, text: str, entities: list[MessageEntity]
) -> tuple[str, list[MessageEntity]]:
    if not head:
        return text, entities
    prefix = f"{head}\n\n" if text else head
    shift = utf16_len(prefix)
    moved = [e.model_copy(update={"offset": e.offset + shift}) for e in entities]
    return prefix + text, moved


def custom_emoji_of(message: Message) -> str | None:
    found = first_custom_emoji_id(message.entities or message.caption_entities)
    if found is None and message.sticker is not None:
        found = message.sticker.custom_emoji_id
    return found


def append_plain(
    text: str, entities: list[MessageEntity], tail: str
) -> tuple[str, list[MessageEntity]]:
    if not tail:
        return text, entities
    if not text:
        return tail, entities
    return f"{text}\n\n{tail}", entities


def custom_emoji_entities(entities: list[MessageEntity] | None) -> list[dict]:
    return dump_entities([e for e in entities or [] if e.type == "custom_emoji"])


def strip_custom_emoji(text: str, raw: list[dict] | None) -> str:
    """Text without premium emoji, for places that cannot render them, such as button labels."""
    data = text.encode("utf-16-le")
    spans = sorted((e["offset"], e["length"]) for e in raw or [] if e.get("type") == "custom_emoji")
    kept, position = b"", 0
    for offset, length in spans:
        kept += data[position * 2 : offset * 2]
        position = offset + length
    kept += data[position * 2 :]
    return " ".join(kept.decode("utf-16-le").split())


def shift_entities(raw: list[dict] | None, shift: int) -> list[MessageEntity]:
    return [e.model_copy(update={"offset": e.offset + shift}) for e in load_entities(raw)]


def labelled(
    label: tuple[str, list[dict]], value: str, value_entities: list[dict] | None = None
) -> tuple[str, list[MessageEntity]]:
    """«<label> <value>» keeping the premium emoji of both parts."""
    text, raw = label
    return f"{text} {value}", load_entities(raw) + shift_entities(
        value_entities, utf16_len(text) + 1
    )


def join_lines(lines: list[tuple[str, list[MessageEntity]]]) -> tuple[str, list[MessageEntity]]:
    text, entities = "", []
    for number, (line, line_entities) in enumerate(lines):
        text += "\n" if number else ""
        shift = utf16_len(text)
        entities += [e.model_copy(update={"offset": e.offset + shift}) for e in line_entities]
        text += line
    return text, entities


def name_marks(text: str, name: str) -> list[MessageEntity]:
    """Bold italic over the first `name` in `text`: a buyer's name in a greeting stands out."""
    at = text.find(name) if name else -1
    if at < 0:
        return []
    offset, length = utf16_len(text[:at]), utf16_len(name)
    return [MessageEntity(type=kind, offset=offset, length=length) for kind in ("bold", "italic")]

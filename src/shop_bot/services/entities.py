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

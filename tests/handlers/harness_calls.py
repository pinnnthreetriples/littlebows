"""Which bot calls the test chat shows as its screen, and the text a screen call carries."""

from dataclasses import dataclass
from html.parser import HTMLParser
from typing import Any

from aiogram.types import MessageEntity

MESSAGE_METHODS = {
    "SendMessage",
    "SendRichMessage",
    "SendPhoto",
    "EditMessageText",
    "EditMessageMedia",
}
SIDE_MESSAGES = {
    "SendAnimation",
    "SendVideo",
    "SendDocument",
    "SendVoice",
    "SendAudio",
    "SendSticker",
    "SendVideoNote",
}  # media under the screen, never the screen itself


class _Reader(HTMLParser):
    """A rich message's html as the text and entities a plain message of it would have."""

    BLOCKS = frozenset({"h3", "p", "blockquote"})
    MARKS = {"b": "bold", "i": "italic", "u": "underline", "s": "strikethrough", "code": "code"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.text = ""
        self.entities: list[MessageEntity] = []
        self.open: list[tuple[str, int, dict[str, str]]] = []
        self.blocks = 0

    def _at(self) -> int:
        return len(self.text.encode("utf-16-le")) // 2

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in self.BLOCKS:
            self.text += "\n\n" if self.blocks else ""
            self.blocks += 1
        elif tag == "br":
            self.text += "\n"
        else:
            self.open.append((tag, self._at(), {k: v or "" for k, v in attrs}))

    def handle_endtag(self, tag: str) -> None:
        if tag in self.BLOCKS or not self.open:
            return
        name, start, attrs = self.open.pop()
        kind = self.MARKS.get(name) or {"a": "text_link", "tg-emoji": "custom_emoji"}.get(name)
        if kind:
            self.entities.append(
                MessageEntity(
                    type=kind,
                    offset=start,
                    length=self._at() - start,
                    url=attrs.get("href"),
                    custom_emoji_id=attrs.get("emoji-id"),
                )
            )

    def handle_data(self, data: str) -> None:
        self.text += data


def shown(html: str) -> tuple[str, list[MessageEntity]]:
    reader = _Reader()
    reader.feed(html.replace("<hr/>", ""))
    return reader.text, sorted(reader.entities, key=lambda e: e.offset)


def plain_of(html: str) -> str:
    """The plain text a rich message shows (services/rich.py)."""
    return shown(html)[0]


@dataclass(frozen=True)
class Screen:
    """A screen call as a plain message: its text, entities and buttons."""

    text: str
    entities: list[MessageEntity]
    reply_markup: Any


def as_plain(call: Any) -> Screen:
    html = rich_html(call.model_dump())
    text, entities = shown(html) if html else (call.text or "", call.entities or [])
    return Screen(text, entities, getattr(call, "reply_markup", None))


def rich_html(fields: dict[str, Any]) -> str | None:
    rich = fields.get("rich_message")
    return rich.get("html") if isinstance(rich, dict) else None


def screen_text(fields: dict[str, Any]) -> str | None:
    """A plain message's text; a rich message reads as the plain text it shows."""
    html = rich_html(fields)
    return fields.get("text") or (plain_of(html) if html is not None else None)

"""Which bot calls the test chat shows as its screen, and the text a screen call carries."""

from typing import Any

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


def screen_text(fields: dict[str, Any]) -> str | None:
    """A plain message's text; a rich message reads as its markup, the html it was sent with."""
    rich = fields.get("rich_message")
    return fields.get("text") or (rich.get("html") if isinstance(rich, dict) else None)

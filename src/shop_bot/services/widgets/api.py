"""Telegram widgets (Bot API 10.4), which aiogram 3.31 does not know yet.

Field names follow core.telegram.org/bots/api (read on 2026-11-11). Whatever the docs only
summarise is listed in docs/VIDEO_WIDGET_FINDINGS.md as unverified.
"""

from aiogram.methods import TelegramMethod
from aiogram.types import Chat, InlineKeyboardMarkup, Message, TelegramObject, User
from pydantic import Field, PrivateAttr

ANSWER_LIMIT_BYTES = 1024  # an answer to a widget query is at most this long


def code_answer(code: str) -> str:
    """The envelope of a refusal or a failure (spec, section 10): {"v":1,"code":"..."}."""
    return f'{{"v":1,"code":"{code}"}}'


class WidgetQueryType(TelegramObject):
    """`type` is «data», «sign_data» or «sent_transaction»; the rest rides in the extras."""

    type: str


class WidgetQuery(TelegramObject):
    """A query a widget sent to the bot with `TelegramWidget.request` (`Update.widget_query`)."""

    id: str
    from_user: User = Field(..., alias="from")
    chat: Chat | None = None
    message_id: int | None = None
    inline_message_id: str | None = None
    chat_instance: str
    chat_type: str | None = None
    # The docs' own example of a plain tap has no `type`; such a query is a «data» one.
    type: WidgetQueryType = Field(default_factory=lambda: WidgetQueryType(type="data"))
    data: str
    widget_id: str | None = None
    _answered: bool = PrivateAttr(default=False)

    @property
    def answered(self) -> bool:
        return self._answered

    async def answer(self, data: str | None = None) -> bool:
        """Answers the query. Telegram takes one answer; the second call is a no-op."""
        if self._answered:
            return False
        self._answered = True
        if data is not None and len(data.encode()) > ANSWER_LIMIT_BYTES:
            data = code_answer("failed")
        return await AnswerWidgetQuery(widget_query_id=self.id, data=data).as_(self.bot)


class SendWidget(TelegramMethod[Message]):
    """Sends a widget: one HTML document with its own CSS and JS (private chats only)."""

    __returning__ = Message
    __api_method__ = "sendWidget"

    chat_id: int | str
    html: str
    width: int | None = None
    height: int | None = None
    public_data: str | None = None
    chat_data: str | None = None
    caption: str | None = None
    allow_queries: bool | None = None  # without it the widget cannot send requests
    disable_notification: bool | None = None
    reply_markup: InlineKeyboardMarkup | None = None


class AnswerWidgetQuery(TelegramMethod[bool]):
    __returning__ = bool
    __api_method__ = "answerWidgetQuery"

    widget_query_id: str
    data: str | None = None


class EditMessageWidgetData(TelegramMethod[bool]):
    """Changes `chat_data`; the widget gets it as the `chatDataChanged` event."""

    __returning__ = bool
    __api_method__ = "editMessageWidgetData"

    chat_id: int | str | None = None
    message_id: int | None = None
    inline_message_id: str | None = None
    public_data: str | None = None
    chat_data: str | None = None

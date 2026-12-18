from collections.abc import AsyncGenerator
from datetime import datetime
from itertools import count
from typing import Any

from aiogram import Bot
from aiogram.client.session.base import BaseSession
from aiogram.methods import SendMediaGroup, TelegramMethod
from aiogram.types import (
    Animation,
    CallbackQuery,
    Chat,
    Document,
    File,
    InlineKeyboardMarkup,
    Message,
    MessageEntity,
    MessageId,
    PhotoSize,
    PreCheckoutQuery,
    RefundedPayment,
    ReplyKeyboardMarkup,
    SuccessfulPayment,
    Update,
    User,
    Video,
    WebhookInfo,
)

from shop_bot.handlers.ui import MENU_NOTE
from tests.handlers.harness_calls import MESSAGE_METHODS, SIDE_MESSAGES, rich_html, screen_text
from tests.handlers.harness_media import caption_of, is_screen_media, media_fields

USER_ID = 1001
TEST_TOKEN = "1:test"  # noqa: S105
ADMIN_ID = 42
INVOICE_LINK = "https://t.me/$stars-invoice"


def _is_screen_call(method: TelegramMethod[Any]) -> bool:
    return type(method).__name__ in MESSAGE_METHODS or is_screen_media(method)


def _is_menu_note(method: TelegramMethod[Any]) -> bool:
    """The menu's note under an admin's edit rows («⌨️ …» in any language) is not the screen."""
    markup, text = getattr(method, "reply_markup", None), str(getattr(method, "text", None))
    return isinstance(markup, ReplyKeyboardMarkup) and text.startswith(MENU_NOTE[:2])


class RecordingSession(BaseSession):
    def __init__(self) -> None:
        super().__init__()
        self.calls: list[TelegramMethod[Any]] = []
        self.sent_ids: dict[int, int] = {}  # id(call) -> id of the message it created
        self.file_bytes = b"file"  # what downloading any file gives
        self._ids = count(100)

    async def make_request(self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None):
        self.calls.append(method)
        name = type(method).__name__
        if isinstance(method, SendMediaGroup):
            return [
                Message(
                    message_id=next(self._ids),
                    date=datetime.now(),
                    chat=Chat(id=int(method.chat_id), type="private"),
                    caption=item.caption,
                )
                for item in method.media
            ]
        if name == "GetMe":
            return User(id=1, is_bot=True, first_name="Бот", username="shop_test_bot")
        if _is_screen_call(method):
            message = self._message_for(method)
            if name.startswith("Send"):
                self.sent_ids[id(method)] = message.message_id
            return message
        if name in SIDE_MESSAGES:
            message = self._message_for(method)
            self.sent_ids[id(method)] = message.message_id
            return message
        if name == "GetFile":
            return File(file_id=method.file_id, file_unique_id="u", file_size=4, file_path="f")
        if name == "CopyMessage":
            return MessageId(message_id=next(self._ids))
        if name == "CreateInvoiceLink":
            return INVOICE_LINK
        if name == "GetWebhookInfo":
            return WebhookInfo(url="", has_custom_certificate=False, pending_update_count=0)
        return True

    def _message_for(self, method: TelegramMethod[Any]) -> Message:
        fields = method.model_dump()
        markup = fields.get("reply_markup")
        inline = markup if isinstance(markup, dict) and "inline_keyboard" in markup else None
        media = media_fields(method)
        return Message(
            # An edit keeps the message's id, as in Telegram.
            message_id=fields.get("message_id") or next(self._ids),
            date=datetime.now(),
            chat=Chat(id=fields.get("chat_id") or USER_ID, type="private"),
            text=None if media else screen_text(fields),
            caption=caption_of(method),
            reply_markup=inline,
            **media,
        )

    async def close(self) -> None:
        return None

    async def stream_content(self, *args: Any, **kwargs: Any) -> AsyncGenerator[bytes, None]:
        yield self.file_bytes


class Chatter:
    def __init__(self, dp: Any, bot: Bot, session: RecordingSession, user_id: int) -> None:
        self.dp, self.bot, self.session, self.user_id = dp, bot, session, user_id
        self._updates = count(1)
        self.last: Message | None = None
        # Most tests are about the shop, not the language: the first /start picks Russian.
        self.auto_lang: str | None = "🇷🇺 Русский"
        self.language_code = "ru"

    def _user(self) -> User:
        return User(
            id=self.user_id,
            is_bot=False,
            first_name="Тест",
            username="tester",
            language_code=self.language_code,
        )

    async def _feed(self, **payload: Any) -> None:
        before = len(self.session.calls)
        update = Update(update_id=next(self._updates), **payload)
        await self.dp.feed_update(self.bot, update)
        for method in self.session.calls[before:]:
            if _is_screen_call(method) and not _is_menu_note(method):
                self.last = self.session._message_for(method)
        if self.auto_lang and self.auto_lang in self.buttons():
            await self.press(self.auto_lang)
            if self.text().startswith("👋"):  # the welcome of a new user: go on to the menu
                await self.press_data("n:main")  # its «В меню»

    async def say(
        self, text: str, entities: list[MessageEntity] | None = None, message_id: int = 1
    ) -> None:
        message = Message(
            message_id=message_id,
            date=datetime.now(),
            chat=Chat(id=self.user_id, type="private"),
            from_user=self._user(),
            text=text,
            entities=entities,
        )
        await self._feed(message=message)

    async def _incoming(self, **content: Any) -> None:
        message = Message(
            message_id=1,
            date=datetime.now(),
            chat=Chat(id=self.user_id, type="private"),
            from_user=self._user(),
            **content,
        )
        await self._feed(message=message)

    async def send_photo(self, file_id: str) -> None:
        photo = PhotoSize(file_id=file_id, file_unique_id=file_id, width=9, height=9)
        await self._incoming(photo=[photo])

    async def send_animation(self, file_id: str, size: int | None = None) -> None:
        """A GIF sent from Telegram: an animation that also arrives as a document."""
        ids = {"file_id": file_id, "file_unique_id": file_id, "file_size": size}
        animation = Animation(**ids, width=9, height=9, duration=1)
        await self._incoming(animation=animation, document=Document(**ids, file_name="a.mp4"))

    async def send_video(self, file_id: str, size: int | None = None) -> None:
        ids = {"file_id": file_id, "file_unique_id": file_id, "file_size": size}
        await self._incoming(video=Video(**ids, width=9, height=9, duration=1))

    async def send_document(
        self, file_name: str, mime_type: str | None = None, size: int | None = None
    ) -> None:
        document = Document(
            file_id=file_name,
            file_unique_id=file_name,
            file_name=file_name,
            mime_type=mime_type,
            file_size=size,
        )
        await self._incoming(document=document)

    async def pre_checkout(self, payload: str, total: int, currency: str = "XTR") -> None:
        query = PreCheckoutQuery(
            id="pcq",
            from_user=self._user(),
            currency=currency,
            total_amount=total,
            invoice_payload=payload,
        )
        await self._feed(pre_checkout_query=query)

    async def pay_stars(self, payload: str, total: int, charge_id: str) -> None:
        payment = SuccessfulPayment(
            currency="XTR",
            total_amount=total,
            invoice_payload=payload,
            telegram_payment_charge_id=charge_id,
            provider_payment_charge_id="",
        )
        message = Message(
            message_id=1,
            date=datetime.now(),
            chat=Chat(id=self.user_id, type="private"),
            from_user=self._user(),
            successful_payment=payment,
        )
        await self._feed(message=message)

    async def refund_stars(self, payload: str, total: int, charge_id: str) -> None:
        """Telegram's service message that took the stars back (it reaches the stars bot)."""
        refund = RefundedPayment(
            currency="XTR",
            total_amount=total,
            invoice_payload=payload,
            telegram_payment_charge_id=charge_id,
        )
        message = Message(
            message_id=1,
            date=datetime.now(),
            chat=Chat(id=self.user_id, type="private"),
            from_user=self._user(),
            refunded_payment=refund,
        )
        await self._feed(message=message)

    async def press(self, label: str) -> None:
        await self.press_data(self.callback_for(label))

    async def press_data(self, data: str) -> None:
        query = CallbackQuery(
            id="q", from_user=self._user(), chat_instance="ci", data=data, message=self.last
        )
        await self._feed(callback_query=query)

    def menu(self) -> list[list[str]]:
        """The keys of the menu under the chat, as the last message that set one shows them."""
        for method in reversed(self.session.calls):
            markup = getattr(method, "reply_markup", None)
            if isinstance(markup, ReplyKeyboardMarkup) and method.chat_id == self.user_id:
                return [[key.text for key in row] for row in markup.keyboard]
        return []

    async def tap(self, label: str) -> None:
        """Presses a key of the menu under the chat: the bot receives its label as a message."""
        assert label in [key for row in self.menu() for key in row], f"{label!r} not in the menu"
        await self.say(label)

    async def open_videos(self) -> None:
        """«🎬 Купить видео», then «Обычное видео»: the screen with the counts."""
        await self.tap("🎬 Купить видео")
        await self.press("Обычное видео")

    def buttons(self) -> list[str]:
        markup = self.last.reply_markup if self.last else None
        if not isinstance(markup, InlineKeyboardMarkup):
            return []
        return [b.text for row in markup.inline_keyboard for b in row]

    def callback_for(self, label: str) -> str:
        assert self.last is not None and isinstance(self.last.reply_markup, InlineKeyboardMarkup)
        for row in self.last.reply_markup.inline_keyboard:
            for button in row:
                if button.text == label or button.text.startswith(label):
                    assert button.callback_data, f"{label} is a link button"
                    return button.callback_data
        raise AssertionError(f"Кнопка {label!r} не найдена среди {self.buttons()}")

    def markup(self) -> InlineKeyboardMarkup:
        assert self.last is not None and isinstance(self.last.reply_markup, InlineKeyboardMarkup)
        return self.last.reply_markup

    def text(self) -> str:
        assert self.last is not None
        return self.last.text or self.last.caption or ""

    def rich(self) -> str | None:
        """The markup of the latest rich message the bot sent or edited."""
        found = (rich_html(c.model_dump()) for c in reversed(self.session.calls))
        return next((html for html in found if html), None)

    def alerts(self) -> list[str]:
        return [
            c.text or "" for c in self.session.calls if type(c).__name__ == "AnswerCallbackQuery"
        ]

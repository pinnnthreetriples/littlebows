"""The bot the web chat drives the handlers with: what it sends to the web user stays on the page.

Its session (`WebSession`) answers the calls a handler makes for the web user's chat itself:
a message, a picture, an edit, a deletion, a button's answer. Everything else is Telegram's and
goes there unchanged: a protected video or a document (the page only says it went to Telegram),
a message to an admin, a question about a chat. A guest has no Telegram chat: such a call waits
for it (guests.py) and the page offers to open the bot there. Outside the web chat
(`web_scope`) every call is Telegram's.

The bot's id is the shop bot's, negated: aiogram keeps a chat's unfinished step under the bot's
id, so a step begun on the page never answers a message typed in Telegram, or the other way."""

import html
import re
import time
from collections.abc import Awaitable, Callable
from datetime import datetime
from typing import Any

from aiogram import Bot
from aiogram.client.default import Default
from aiogram.client.session.base import BaseSession
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import (
    AnswerCallbackQuery,
    CopyMessage,
    CopyMessages,
    DeleteMessage,
    DeleteMessages,
    EditMessageMedia,
    ForwardMessage,
    ForwardMessages,
    SendAnimation,
    SendChatAction,
    SendMediaGroup,
    SendMessage,
    SendPhoto,
    SendVideo,
    TelegramMethod,
)
from aiogram.types import Chat, InlineKeyboardButton, InlineKeyboardMarkup, Message, MessageId
from aiogram.utils.token import extract_bot_id
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import web_video
from shop_bot.services.i18n import mark, t
from shop_bot.services.identity import is_web_guest
from shop_bot.services.web_guests import adopt_link
from shop_bot.services.web_scope import web_user
from shop_bot.webchat import bodies
from shop_bot.webchat.calls import pay_call, pays_in_telegram, relinked, waiting_call
from shop_bot.webchat.chat import WebChat
from shop_bot.webchat.edits import EDITS
from shop_bot.webchat.files import ref_of
from shop_bot.webchat.slot import as_send
from shop_bot.webchat.updates import CALLBACK_PREFIX

SENT_TO_TELEGRAM = mark("📨 Отправлено вам в Telegram")
IN_TELEGRAM = mark(
    "Это откроется в Telegram. Нажмите кнопку ниже: всё, что вы сделали на сайте, перенесётся туда."
)
OPEN_TELEGRAM = web_video.OPEN_TELEGRAM
WAY_SECONDS = 60  # several videos sent at once: the way to them is shown once
MEDIA = {SendPhoto: ("photo", "photo"), SendVideo: ("video", "video")}
MEDIA[SendAnimation] = ("animation", "animation")
ELSEWHERE = (CopyMessage, CopyMessages, ForwardMessage, ForwardMessages, SendMediaGroup)
TAG = re.compile(r"<[^>]+>")


class WebBot(Bot):
    @property
    def id(self) -> int:
        return -extract_bot_id(self.token)


def _plain(text: str, parse_mode: Any) -> str:
    """Texts are sent with entities; an HTML one (rare) loses its tags rather than shows them."""
    return html.unescape(TAG.sub("", text)) if parse_mode == "HTML" else text


def _resolved(bot: Bot, found: Any) -> Any:
    """The method with the bot's defaults in place of aiogram's `Default` marks (which are
    truthy, so `protect_content` would always look set); its media too."""
    if isinstance(found, list):
        return [_resolved(bot, item) for item in found]
    if not isinstance(found, BaseModel):
        return found
    update = {}
    for name in type(found).model_fields:
        value = getattr(found, name, None)
        if isinstance(value, Default):
            update[name] = getattr(bot.default, value.name, None)
        elif name == "media" and isinstance(value, BaseModel | list):
            update[name] = _resolved(bot, value)
    return found.model_copy(update=update) if update else found


def _shown(user_id: int, message_id: int, text: str | None = None) -> Message:
    chat = Chat(id=user_id, type="private")
    return Message(message_id=message_id, date=datetime.now(), chat=chat, text=text)


def _chat_of(method: TelegramMethod[Any]) -> int | None:
    chat_id = getattr(method, "chat_id", None)
    return chat_id if isinstance(chat_id, int) else None


def _elsewhere(method: TelegramMethod[Any]) -> bool:
    """A message that is no screen: it goes to the Telegram chat."""
    if isinstance(method, ELSEWHERE):
        return True
    if type(method) in MEDIA:
        return bool(getattr(method, "protect_content", None))
    return type(method).__name__.startswith("Send") and not isinstance(
        method, SendMessage | SendChatAction
    )


class WebSession(BaseSession):
    def __init__(
        self, real: BaseSession, chat: WebChat, maker: async_sessionmaker | None = None
    ) -> None:
        """`maker`: the shop's database, for the owner's screen in place of a protected video."""
        super().__init__()
        self.real, self.chat, self.maker = real, chat, maker
        self._way_shown: dict[int, float] = {}

    async def make_request(
        self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None
    ) -> Any:
        user_id = web_user()
        if user_id is None:
            return await self.real(bot, method, timeout)
        if isinstance(method, AnswerCallbackQuery):
            return await self._answer(bot, user_id, method, timeout)
        if _chat_of(method) != user_id:
            return await self.real(bot, method, timeout)
        local = _resolved(bot, method)
        if is_web_guest(user_id) and pays_in_telegram(local):
            local = await self._pay_in_telegram(bot, user_id, local)
        if _elsewhere(local):
            video = bool(getattr(local, "protect_content", None))
            return await self._to_telegram(bot, user_id, method, timeout, video)
        if isinstance(local, EditMessageMedia):
            moved = await self._video_into_text(bot, user_id, local, timeout)
            if moved is not None:
                return moved
        edit = EDITS.get(type(local))
        if edit is not None:
            return await edit(self.chat, user_id, local)
        return await self._own(user_id, local)

    async def _video_into_text(
        self, bot: Bot, user_id: int, method: EditMessageMedia, timeout: int | None
    ) -> Any:
        """A video put into a text message on the page goes to Telegram (slot.py)."""
        body = await self.chat.store.get(user_id, method.message_id or 0)
        send = as_send(method)
        if body is None or body.get("media") or send is None:
            return None
        shown = await self._to_telegram(bot, user_id, send, timeout, video=True)
        await self.chat.delete(user_id, method.message_id or 0)
        return shown

    async def _answer(
        self, bot: Bot, user_id: int, method: AnswerCallbackQuery, timeout: int | None
    ) -> bool:
        if not method.callback_query_id.startswith(CALLBACK_PREFIX):
            return await self.real(bot, method, timeout)
        if method.text:
            await self.chat.toast(user_id, method.text, bool(method.show_alert))
        return True

    async def _to_telegram(
        self, bot: Bot, user_id: int, method: TelegramMethod[Any], timeout: int | None, video: bool
    ) -> Any:
        """`video`: protected content, the kind the shop sells — the page shows the way to it."""
        if is_web_guest(user_id):
            note = await self._wait_for_telegram(bot, user_id, method, video)
        else:
            await self.real(bot, method, timeout)
            shows = video and self.maker is not None
            way = await self._way(user_id, await self._bot_link(bot)) if shows else None
            body = bodies.text_body(*way) if way else bodies.service(t(SENT_TO_TELEGRAM))
            note = await self.chat.send(user_id, body)
        if isinstance(method, CopyMessage):
            return MessageId(message_id=note)
        if isinstance(method, CopyMessages | ForwardMessages):
            return [MessageId(message_id=note)]
        if isinstance(method, SendMediaGroup):
            return [_shown(user_id, note)]
        return _shown(user_id, note)

    async def _wait_for_telegram(
        self, bot: Bot, user_id: int, method: TelegramMethod[Any], video: bool
    ) -> int:
        """A guest's call that only Telegram can make: it waits, and the page shows the way."""
        call = waiting_call(_resolved(bot, method))
        if call is not None:
            await self.chat.store.wait(user_id, call)
        link = await self._adopt(bot, user_id)
        way = await self._way(user_id, link) if video else None
        if way:
            return await self.chat.send(user_id, bodies.text_body(*way))
        button = InlineKeyboardButton(text=t(OPEN_TELEGRAM), url=link)
        markup = InlineKeyboardMarkup(inline_keyboard=[[button]])
        return await self.chat.send(user_id, bodies.text_body(t(IN_TELEGRAM), None, markup))

    async def _bot_link(self, bot: Bot) -> str:
        me = await bot.me()
        return f"https://t.me/{me.username or ''}"

    async def _way(self, user_id: int, link: str) -> web_video.Way | None:
        """The owner's screen in place of a video (services/web_video.py), once for the videos
        sent together; None when the plain note is to be shown."""
        now = time.monotonic()
        if self.maker is None or now - self._way_shown.get(user_id, -WAY_SECONDS) < WAY_SECONDS:
            return None
        async with self.maker() as session:
            way = await web_video.way(Uow(session), user_id, link)
        if way is not None:
            self._way_shown = {k: v for k, v in self._way_shown.items() if now - v < WAY_SECONDS}
            self._way_shown[user_id] = now
        return way

    async def _pay_in_telegram(self, bot: Bot, user_id: int, method: Any) -> Any:
        """A guest's invoice screen: its pay button opens the bot in Telegram, where the same
        screen waits (the invoice moves to the Telegram account, guests.py)."""
        call = pay_call(method)
        if call is not None:
            await self.chat.store.wait(user_id, call)
        link = await self._adopt(bot, user_id)
        return method.model_copy(update={"reply_markup": relinked(method.reply_markup, link)})

    async def _adopt(self, bot: Bot, user_id: int) -> str:
        me = await bot.me()
        return adopt_link(me.username or "", self.chat.token, user_id)

    async def _own(self, user_id: int, method: TelegramMethod[Any]) -> Any:
        handlers: dict[type, Callable[[int, Any], Awaitable[Any]]] = {
            SendChatAction: self._typing,
            DeleteMessage: self._delete,
            DeleteMessages: self._delete_many,
            SendMessage: self._text,
        }
        handlers |= dict.fromkeys(MEDIA, self._media)
        handle = handlers.get(type(method))
        if handle is None:
            return True  # pins, reactions and the like: nothing on the page
        return await handle(user_id, method)

    async def _typing(self, user_id: int, _method: SendChatAction) -> bool:
        await self.chat.typing(user_id)
        return True

    async def _delete(self, user_id: int, method: DeleteMessage) -> bool:
        if not await self.chat.delete(user_id, method.message_id):
            raise TelegramBadRequest(method, "Bad Request: message to delete not found")
        return True

    async def _delete_many(self, user_id: int, method: DeleteMessages) -> bool:
        for message_id in method.message_ids:
            await self.chat.delete(user_id, message_id)
        return True

    async def _text(self, user_id: int, method: SendMessage) -> Message:
        text = _plain(method.text, method.parse_mode)
        await self._keyboard(user_id, method.reply_markup)
        body = bodies.text_body(text, method.entities, method.reply_markup)
        return _shown(user_id, await self.chat.send(user_id, body), text)

    async def _media(self, user_id: int, method: Any) -> Message:
        kind, field = MEDIA[type(method)]
        caption = _plain(method.caption or "", method.parse_mode)
        body = bodies.text_body(caption, method.caption_entities, method.reply_markup)
        await self._keyboard(user_id, method.reply_markup)
        body["media"] = bodies.media(kind, ref_of(getattr(method, field)), method.has_spoiler)
        body["above"] = bool(method.show_caption_above_media)
        return _shown(user_id, await self.chat.send(user_id, body))

    async def _keyboard(self, user_id: int, markup: Any) -> None:
        rows = bodies.keyboard(markup)
        if rows is not False:
            await self.chat.keyboard(user_id, rows if isinstance(rows, list) and rows else None)

    async def close(self) -> None:
        return None  # the real session is the shop bot's: it closes it

    async def stream_content(self, *args: Any, **kwargs: Any):
        async for chunk in self.real.stream_content(*args, **kwargs):
            yield chunk

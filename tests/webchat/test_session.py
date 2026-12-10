"""WebSession: what a handler sends to the web user stays on the page, the rest goes to Telegram."""

from collections.abc import AsyncIterator
from dataclasses import dataclass

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import (
    AnswerCallbackQuery,
    CopyMessage,
    DeleteMessage,
    DeleteMessages,
    EditMessageCaption,
    EditMessageMedia,
    EditMessageReplyMarkup,
    EditMessageText,
    PinChatMessage,
    SendChatAction,
    SendDocument,
    SendMediaGroup,
    SendMessage,
    SendPhoto,
    SendVideo,
)
from aiogram.types import (
    BufferedInputFile,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    InputMediaPhoto,
    KeyboardButton,
    MessageEntity,
    MessageId,
    ReplyKeyboardMarkup,
    ReplyKeyboardRemove,
    WebAppInfo,
)

from shop_bot.webchat import edits
from shop_bot.webchat.bot import WebBot, WebSession
from shop_bot.webchat.chat import WebChat
from shop_bot.webchat.driver import scoped
from shop_bot.webchat.hub import Hub
from shop_bot.webchat.store import ChatStore
from tests.handlers.harness import TEST_TOKEN, RecordingSession

ME, ADMIN = 5005, 9009
ICON = "5249324237650414347"  # a premium emoji, as the back buttons have
MARKUP = InlineKeyboardMarkup(
    inline_keyboard=[
        [
            InlineKeyboardButton(
                text="Купить", callback_data="buy", style="success", icon_custom_emoji_id=ICON
            )
        ],
        [InlineKeyboardButton(text="Сайт", url="https://example.com")],
        [InlineKeyboardButton(text="Игры", web_app=WebAppInfo(url="https://games.test/"))],
        [InlineKeyboardButton(text="Поделиться", switch_inline_query="x")],
    ]
)


@dataclass
class Rig:
    bot: WebBot
    chat: WebChat
    telegram: RecordingSession

    async def __call__(self, method):
        with scoped(ME), self.chat.hub.collect(ME) as ops:
            result = await self.bot(method)
        self.ops = ops
        return result


@pytest.fixture
async def rig(tmp_path) -> AsyncIterator[Rig]:
    store = ChatStore(f"sqlite+aiosqlite:///{tmp_path / 'web.db'}")
    chat = WebChat(store, Hub(), TEST_TOKEN)
    telegram = RecordingSession()
    real = Bot(TEST_TOKEN, session=telegram)
    yield Rig(WebBot(TEST_TOKEN, session=WebSession(real.session, chat)), chat, telegram)
    await store.close()


async def test_the_web_bot_keeps_its_own_steps(rig: Rig) -> None:
    assert rig.bot.id == -int(TEST_TOKEN.split(":")[0])


async def test_outside_the_web_chat_everything_is_telegrams(rig: Rig) -> None:
    await rig.bot(SendMessage(chat_id=ME, text="hi"))
    assert [type(c) for c in rig.telegram.calls] == [SendMessage]


async def test_a_screen_stays_on_the_page_with_its_buttons(rig: Rig) -> None:
    bold = [
        MessageEntity(type="bold", offset=0, length=6),
        MessageEntity(type="phone_number", offset=0, length=1),
        MessageEntity(type="custom_emoji", offset=7, length=2, custom_emoji_id="77"),
    ]
    sent = await rig(SendMessage(chat_id=ME, text="Привет 🎀", entities=bold, reply_markup=MARKUP))
    body = await rig.chat.store.get(ME, sent.message_id)
    assert body["entities"] == [
        {"type": "bold", "offset": 0, "length": 6},
        {"type": "custom_emoji", "offset": 7, "length": 2, "custom_emoji_id": "77"},
    ]
    assert body["rows"] == [
        [{"text": "Купить", "style": "success", "icon": ICON, "data": "buy"}],
        [{"text": "Сайт", "url": "https://example.com"}],
        [{"text": "Игры", "app": "https://games.test/"}],
    ]
    assert rig.ops[0]["op"] == "msg" and rig.telegram.calls == []


async def test_the_menu_under_the_input_is_kept_and_removed(rig: Rig) -> None:
    keys = ReplyKeyboardMarkup(
        keyboard=[
            [
                KeyboardButton(text="Купить видео", style="success", icon_custom_emoji_id=ICON),
                KeyboardButton(text="🌐"),
            ]
        ]
    )
    await rig(SendMessage(chat_id=ME, text="Меню", reply_markup=keys))
    assert await rig.chat.store.keyboard(ME) == [
        [{"text": "Купить видео", "style": "success", "icon": ICON}, {"text": "🌐"}]
    ]
    await rig(SendMessage(chat_id=ME, text="—", reply_markup=ReplyKeyboardRemove()))
    assert await rig.chat.store.keyboard(ME) is None


async def test_html_loses_its_tags(rig: Rig) -> None:
    sent = await rig(SendMessage(chat_id=ME, text="<b>Да</b> &amp; нет", parse_mode="HTML"))
    assert sent.text == "Да & нет"


async def test_a_picture_is_kept_for_the_page(rig: Rig) -> None:
    photo = BufferedInputFile(b"png", filename="a.png")
    sent = await rig(SendPhoto(chat_id=ME, photo=photo, caption="Карта", has_spoiler=True))
    body = await rig.chat.store.get(ME, sent.message_id)
    assert body["media"]["ref"].startswith("up:") and body["media"]["spoiler"]
    assert rig.ops[0]["body"]["media"]["url"].startswith("/w/file/")
    assert "ref" not in rig.ops[0]["body"]["media"]


async def test_protected_videos_and_documents_go_to_telegram(rig: Rig) -> None:
    await rig(SendVideo(chat_id=ME, video="vid", protect_content=True))
    await rig(SendDocument(chat_id=ME, document="doc"))
    copied = await rig(CopyMessage(chat_id=ME, from_chat_id=-100, message_id=5))
    album = await rig(SendMediaGroup(chat_id=ME, media=[InputMediaPhoto(media="p")]))
    assert [type(c) for c in rig.telegram.calls] == [
        SendVideo,
        SendDocument,
        CopyMessage,
        SendMediaGroup,
    ]
    assert isinstance(copied, MessageId) and len(album) == 1
    history = await rig.chat.history(ME)
    assert len(history) == 4 and all(m["body"]["service"] for m in history)


async def test_messages_to_others_go_to_telegram(rig: Rig) -> None:
    await rig(SendMessage(chat_id=ADMIN, text="Новый заказ"))
    assert [c.chat_id for c in rig.telegram.calls] == [ADMIN]


async def test_a_buttons_answer_is_a_toast_on_the_page(rig: Rig) -> None:
    await rig(AnswerCallbackQuery(callback_query_id="web1", text="Готово", show_alert=True))
    assert rig.ops == [{"op": "toast", "text": "Готово", "alert": True}]
    await rig(AnswerCallbackQuery(callback_query_id="tg1"))
    assert [type(c) for c in rig.telegram.calls] == [AnswerCallbackQuery]


async def test_typing_deleting_and_the_rest(rig: Rig) -> None:
    one = await rig(SendMessage(chat_id=ME, text="1"))
    two = await rig(SendMessage(chat_id=ME, text="2"))
    assert await rig(SendChatAction(chat_id=ME, action="typing"))
    assert rig.ops == [{"op": "typing"}]
    assert await rig(DeleteMessage(chat_id=ME, message_id=one.message_id))
    with pytest.raises(TelegramBadRequest):
        await rig(DeleteMessage(chat_id=ME, message_id=one.message_id))
    assert await rig(DeleteMessages(chat_id=ME, message_ids=[two.message_id, 999]))
    assert await rig(PinChatMessage(chat_id=ME, message_id=1))
    assert await rig.chat.history(ME) == [] and rig.telegram.calls == []


async def test_edits_are_refused_as_telegram_refuses_them(rig: Rig) -> None:
    text = await rig(SendMessage(chat_id=ME, text="Текст"))
    photo = await rig(SendPhoto(chat_id=ME, photo="file-id", caption="Фото"))
    cases = [
        (EditMessageText(chat_id=ME, message_id=999, text="x"), edits.NOT_FOUND),
        (EditMessageText(chat_id=ME, message_id=photo.message_id, text="x"), edits.NO_TEXT),
        (EditMessageCaption(chat_id=ME, message_id=text.message_id, caption="x"), edits.NO_MEDIA),
        (
            EditMessageMedia(
                chat_id=ME, message_id=text.message_id, media=InputMediaPhoto(media="p")
            ),
            edits.NO_MEDIA,
        ),
    ]
    for method, refusal in cases:
        with pytest.raises(TelegramBadRequest) as caught:
            await rig(method)
        assert refusal in str(caught.value)


async def test_edits_change_the_message_in_place(rig: Rig) -> None:
    text = await rig(SendMessage(chat_id=ME, text="Текст"))
    photo = await rig(SendPhoto(chat_id=ME, photo="file-id", caption="Фото"))
    edited = await rig(
        EditMessageText(chat_id=ME, message_id=text.message_id, text="Новый", reply_markup=MARKUP)
    )
    assert edited.text == "Новый" and rig.ops[0]["body"]["edited"]
    await rig(EditMessageCaption(chat_id=ME, message_id=photo.message_id, caption="Подпись"))
    media = InputMediaPhoto(media="other", caption="Другое", has_spoiler=True)
    changed = await rig(EditMessageMedia(chat_id=ME, message_id=photo.message_id, media=media))
    assert changed.caption == "Другое"
    await rig(EditMessageReplyMarkup(chat_id=ME, message_id=text.message_id))
    body = await rig.chat.store.get(ME, photo.message_id)
    assert (body["media"]["ref"], body["media"]["spoiler"]) == ("other", True)
    assert (await rig.chat.store.get(ME, text.message_id))["rows"] == []

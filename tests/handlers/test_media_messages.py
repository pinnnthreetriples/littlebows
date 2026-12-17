"""A screen with a photo, a GIF or a video: how it is sent, edited in place and degraded."""

from datetime import datetime
from types import SimpleNamespace
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.types import Animation, CallbackQuery, Chat, Message, PhotoSize, User, Video

from shop_bot.handlers.ui import _edit, show
from shop_bot.repos.uow import Uow
from shop_bot.services.messages import edit_by_id, has_media, send
from shop_bot.services.render import BtnSpec, Media, Rendered
from tests.handlers.harness import RecordingSession

KINDS = [
    ("photo", "SendPhoto", "photo", "InputMediaPhoto"),
    ("animation", "SendAnimation", "animation", "InputMediaAnimation"),
    ("video", "SendVideo", "video", "InputMediaVideo"),
]
BUTTON = [[BtnSpec("Дальше", callback="x")]]


def _screen(kind: str, spoiler: bool = False, above: bool = False) -> Rendered:
    media = Media("FILE", kind, spoiler, above)
    return Rendered(text="Подпись", media=media, rows=BUTTON)


def _calls(bot: Bot) -> list[Any]:
    assert isinstance(bot.session, RecordingSession)
    return bot.session.calls


def _message(bot: Bot, **content: Any) -> Message:
    message = Message(message_id=7, date=datetime.now(), chat=Chat(id=5, type="private"), **content)
    return message.as_(bot)


def _with(kind: str) -> dict[str, Any]:
    ids = {"file_id": "o", "file_unique_id": "o"}
    return {
        "photo": {"photo": [PhotoSize(**ids, width=1, height=1)]},
        "animation": {"animation": Animation(**ids, width=1, height=1, duration=1)},
        "video": {"video": Video(**ids, width=1, height=1, duration=1)},
        "text": {"text": "старый"},
    }[kind]


@pytest.mark.parametrize(("kind", "method", "field", "_input"), KINDS)
async def test_each_kind_goes_out_with_its_own_method(
    bot: Bot, kind: str, method: str, field: str, _input: str
) -> None:
    await send(bot, 5, _screen(kind))
    (call,) = _calls(bot)
    assert type(call).__name__ == method
    assert getattr(call, field) == "FILE" and call.caption == "Подпись"
    assert call.has_spoiler is None and call.show_caption_above_media is None
    assert call.reply_markup is not None


@pytest.mark.parametrize("kind", ["photo", "animation", "video"])
async def test_spoiler_and_text_above_are_passed_only_when_on(bot: Bot, kind: str) -> None:
    await send(bot, 5, _screen(kind, spoiler=True, above=True))
    (call,) = _calls(bot)
    assert call.has_spoiler is True and call.show_caption_above_media is True


@pytest.mark.parametrize(("kind", "_method", "_field", "input_type"), KINDS)
async def test_edit_in_place_builds_the_input_media_of_its_kind(
    bot: Bot, kind: str, _method: str, _field: str, input_type: str
) -> None:
    assert await edit_by_id(bot, 5, 7, _screen(kind, spoiler=True, above=True))
    (call,) = _calls(bot)
    assert type(call).__name__ == "EditMessageMedia"
    assert type(call.media).__name__ == input_type
    assert call.media.media == "FILE" and call.media.has_spoiler is True
    assert call.media.show_caption_above_media is True and call.media.parse_mode is None


async def test_a_text_screen_is_edited_as_text(bot: Bot) -> None:
    assert await edit_by_id(bot, 5, 7, Rendered(text="Просто текст"))
    assert type(_calls(bot)[0]).__name__ == "EditMessageText"


@pytest.mark.parametrize("old", ["photo", "animation", "video"])
@pytest.mark.parametrize("new", ["photo", "animation", "video"])
async def test_photo_gif_and_video_swap_in_place(bot: Bot, old: str, new: str) -> None:
    assert await _edit(_message(bot, **_with(old)), _screen(new))
    assert [type(c).__name__ for c in _calls(bot)] == ["EditMessageMedia"]


@pytest.mark.parametrize("kind", ["photo", "animation", "video"])
async def test_text_and_media_never_swap_in_place(bot: Bot, kind: str) -> None:
    assert not await _edit(_message(bot, **_with("text")), _screen(kind))
    assert not await _edit(_message(bot, **_with(kind)), Rendered(text="Текст"))
    assert _calls(bot) == []


async def test_a_text_message_is_edited_as_text(bot: Bot) -> None:
    assert await _edit(_message(bot, **_with("text")), Rendered(text="Новый"))
    assert type(_calls(bot)[0]).__name__ == "EditMessageText"


def test_has_media_sees_all_three_kinds(bot: Bot) -> None:
    assert [has_media(_message(bot, **_with(k))) for k in ("photo", "animation", "video")] == [
        True,
        True,
        True,
    ]
    assert not has_media(_message(bot, **_with("text")))


def _refuse(bot: Bot, names: set[str], reason: str) -> list[str]:
    """Telegram refuses these methods; the names of the refused calls are returned."""
    session = bot.session
    assert isinstance(session, RecordingSession)
    original = session.make_request
    refused: list[str] = []

    async def strict(bot: Bot, method: Any, timeout: int | None = None):
        if type(method).__name__ in names:
            refused.append(type(method).__name__)
            raise TelegramBadRequest(method=method, message=f"Bad Request: {reason}")
        return await original(bot, method, timeout)

    session.make_request = strict  # type: ignore[method-assign]
    return refused


@pytest.mark.parametrize(("kind", "method", "_field", "_input"), KINDS)
async def test_a_stale_file_id_degrades_to_the_text_screen(
    bot: Bot, kind: str, method: str, _field: str, _input: str
) -> None:
    refused = _refuse(bot, {method}, "wrong file identifier/HTTP URL specified")
    sent = await send(bot, 5, _screen(kind))
    assert refused == [method]
    assert [type(c).__name__ for c in _calls(bot)] == ["SendMessage"]
    text = _calls(bot)[-1]
    assert text.text == "Подпись" and text.reply_markup is not None
    assert sent.text == "Подпись" and not has_media(sent)


async def test_a_media_screen_without_text_degrades_to_a_blank_message(bot: Bot) -> None:
    _refuse(bot, {"SendVideo"}, "wrong file identifier/HTTP URL specified")
    screen = Rendered(text="", media=Media("FILE", "video"))
    await send(bot, 5, screen)
    assert type(_calls(bot)[-1]).__name__ == "SendMessage"


async def test_other_errors_still_raise(bot: Bot) -> None:
    _refuse(bot, {"SendMessage"}, "chat not found")
    with pytest.raises(TelegramBadRequest):
        await send(bot, 5, Rendered(text="x"))


async def test_a_refused_edit_lets_the_caller_resend(bot: Bot) -> None:
    _refuse(bot, {"EditMessageMedia"}, "wrong file identifier/HTTP URL specified")
    assert not await edit_by_id(bot, 5, 7, _screen("video"))


def _ctx(bot: Bot, uow: Uow) -> Any:
    """What `show` needs of a handler's context."""
    return SimpleNamespace(bot=bot, uow=uow)


def _press(bot: Bot, message: Message) -> CallbackQuery:
    user = User(id=5, is_bot=False, first_name="Тест")
    query = CallbackQuery(id="q", from_user=user, chat_instance="c", data="x", message=message)
    return query.as_(bot)


@pytest.mark.parametrize(
    ("old", "new"),
    [("text", "video"), ("text", "animation"), ("photo", "text"), ("video", "text")],
)
async def test_a_button_between_text_and_media_sends_a_new_message(
    bot: Bot, uow: Uow, old: str, new: str
) -> None:
    screen = Rendered(text="Новый") if new == "text" else _screen(new)
    await show(_press(bot, _message(bot, **_with(old))), screen, _ctx(bot, uow))
    names = [type(c).__name__ for c in _calls(bot)]
    assert "EditMessageMedia" not in names and "EditMessageText" not in names
    assert names.count("DeleteMessage") == 1  # the old message goes away
    assert any(n.startswith("Send") for n in names)


async def test_a_button_between_two_media_edits_in_place(bot: Bot, uow: Uow) -> None:
    await show(_press(bot, _message(bot, **_with("photo"))), _screen("video"), _ctx(bot, uow))
    names = [type(c).__name__ for c in _calls(bot)]
    assert "EditMessageMedia" in names and "DeleteMessage" not in names

"""A picture the bot draws itself: uploaded as bytes once, then sent by the file id it got."""

from collections.abc import Iterator
from datetime import datetime
from typing import Any

import pytest
from aiogram import Bot
from aiogram.types import BufferedInputFile, Chat, Message, PhotoSize

from shop_bot.handlers.ui import _edit
from shop_bot.services import uploads
from shop_bot.services.messages import edit_by_id, send
from shop_bot.services.render import Media, Rendered
from tests.handlers.harness import RecordingSession

PNG = b"\x89PNG drawn"


@pytest.fixture(autouse=True)
def _fresh_uploads() -> Iterator[None]:
    uploads.forget_all()
    yield
    uploads.forget_all()


def _card(key: str = "card:1") -> Rendered:
    return Rendered(text="Подпись", media=Media(key, upload=PNG))


def _calls(bot: Bot) -> list[Any]:
    assert isinstance(bot.session, RecordingSession)
    return bot.session.calls


def _photo_message(bot: Bot) -> Message:
    photo = [PhotoSize(file_id="old", file_unique_id="old", width=1, height=1)]
    message = Message(
        message_id=7, date=datetime.now(), chat=Chat(id=5, type="private"), photo=photo
    )
    return message.as_(bot)


def test_a_drawn_picture_is_not_a_file_id_of_the_screen() -> None:
    assert _card().photo is None
    assert Rendered(text="x", media=Media("AgAC")).photo == "AgAC"


async def test_first_send_uploads_the_bytes_and_keeps_the_file_id(bot: Bot) -> None:
    await send(bot, 5, _card())
    (call,) = _calls(bot)
    assert type(call).__name__ == "SendPhoto"
    assert isinstance(call.photo, BufferedInputFile) and call.photo.data == PNG
    assert uploads.known("card:1") == "p"  # the id the test Telegram gives a photo


async def test_the_same_picture_goes_by_its_file_id_the_second_time(bot: Bot) -> None:
    await send(bot, 5, _card())
    await send(bot, 5, _card())
    assert _calls(bot)[1].photo == "p"


async def test_another_key_is_uploaded_again(bot: Bot) -> None:
    await send(bot, 5, _card("card:1"))
    await send(bot, 5, _card("card:2"))
    assert isinstance(_calls(bot)[1].photo, BufferedInputFile)


async def test_editing_by_id_uploads_and_remembers(bot: Bot) -> None:
    assert await edit_by_id(bot, 5, 7, _card())
    (call,) = _calls(bot)
    assert type(call).__name__ == "EditMessageMedia"
    assert isinstance(call.media.media, BufferedInputFile)
    assert uploads.known("card:1") == "p"


async def test_editing_the_pressed_message_uploads_and_remembers(bot: Bot) -> None:
    assert await _edit(_photo_message(bot), _card())
    assert uploads.known("card:1") == "p"
    assert await _edit(_photo_message(bot), _card())
    assert _calls(bot)[1].media.media == "p"


def test_the_oldest_keys_are_dropped_past_the_limit() -> None:
    for n in range(uploads.KEEP + 1):
        uploads.remember(f"k{n}", f"id{n}")
    assert uploads.known("k0") is None
    assert uploads.known(f"k{uploads.KEEP}") == f"id{uploads.KEEP}"


def test_a_used_key_is_kept_over_older_ones() -> None:
    uploads.remember("old", "a")
    for n in range(uploads.KEEP - 1):
        uploads.remember(f"k{n}", "x")
    assert uploads.known("old") == "a"  # used: now the newest
    uploads.remember("one-more", "x")
    assert uploads.known("old") == "a" and uploads.known("k0") is None


def test_note_ignores_screens_without_a_drawn_picture(bot: Bot) -> None:
    uploads.note(Media("AgAC"), _photo_message(bot))
    uploads.note(None, _photo_message(bot))
    uploads.note(Media("card:1", upload=PNG), True)
    assert uploads.known("AgAC") is None and uploads.known("card:1") is None

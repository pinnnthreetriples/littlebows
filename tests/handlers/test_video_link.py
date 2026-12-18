"""The link on a video number («?start=vid_589»): the admin gets that video; nobody else does, and
the other start payloads (a referral tag, an archive link) work as before."""

from typing import Any

import pytest
from aiogram.exceptions import TelegramBadRequest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.db.models.videos import VideoLink
from shop_bot.services.video_peek import MAX_ID, link_id_of, payload_of
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter

MEDIA = ("SendVideo", "SendDocument", "CopyMessage")


async def add_link(maker: async_sessionmaker, **fields: Any) -> int:
    async with maker() as s:
        link = VideoLink(**{"url": "https://mega.nz/file/x#key", **fields})
        s.add(link)
        await s.commit()
        return link.id


def sent(chat: Chatter, *names: str) -> list[Any]:
    return [c for c in chat.session.calls if type(c).__name__ in names]


@pytest.mark.parametrize(
    ("args", "expected"),
    [
        ("vid_589", 589),
        ("vid_1", 1),
        (f"vid_{MAX_ID}", MAX_ID),
        (None, None),
        ("", None),
        ("vid_", None),
        ("vid_0", None),
        ("vid_007", None),
        ("vid_5x", None),
        ("vid_-5", None),
        ("vid_5 ", None),
        ("VID_5", None),
        ("xvid_5", None),
        ("vid_5_6", None),
        (f"vid_{MAX_ID + 1}", None),
        ("vid_" + "9" * 30, None),
        ("vk_october", None),
        ("archive_5", None),
    ],
)
def test_only_a_plain_number_after_the_prefix_names_a_video(
    args: str | None, expected: int | None
) -> None:
    assert link_id_of(args) == expected


def test_the_payload_is_short_and_made_of_what_a_start_link_allows() -> None:
    payload = payload_of(MAX_ID)
    assert payload == f"vid_{MAX_ID}" and len(payload) <= 64
    assert all(ch.isalnum() or ch in "_-" for ch in payload) and payload.isascii()


async def test_the_admin_gets_a_saved_video_with_the_caption_and_the_command_goes(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    link_id = await add_link(sessionmaker, file_id="vf", media_kind="video")
    await admin.say(f"/start vid_{link_id}")
    [video] = sent(admin, "SendVideo")
    assert video.chat_id == ADMIN_ID and video.video == "vf"
    assert video.caption == f"🎬 Видео №{link_id}"
    assert sent(admin, "DeleteMessage")  # the typed command does not stay in the chat
    # no «недоступно»: the one message under the video is its piece for the game
    [piece] = sent(admin, "SendMessage")
    assert "🎞 Размытый кусочек для игры: ещё не сделан" in piece.text


async def test_a_saved_document_is_sent_as_a_document(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    link_id = await add_link(sessionmaker, file_id="df", media_kind="document")
    await admin.say(f"/start vid_{link_id}")
    [document] = sent(admin, "SendDocument")
    assert document.document == "df" and document.caption == f"🎬 Видео №{link_id}"
    assert not sent(admin, "SendVideo")


async def test_a_channel_post_is_copied_with_our_caption_and_no_buttons(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    link_id = await add_link(sessionmaker, url="https://t.me/c/123456/42")
    await admin.say(f"/start vid_{link_id}")
    [copy] = sent(admin, "CopyMessage")
    assert copy.chat_id == ADMIN_ID and copy.from_chat_id == -100123456
    assert copy.message_id == 42 and copy.caption == f"🎬 Видео №{link_id}"
    assert copy.caption_entities == [] and not copy.reply_markup.inline_keyboard


async def test_an_external_link_comes_as_text_with_no_preview(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    link_id = await add_link(sessionmaker, url="https://mega.nz/file/abc#key")
    await admin.say(f"/start vid_{link_id}")
    [message] = sent(admin, "SendMessage")
    assert message.text == f"🎬 Видео №{link_id}\nhttps://mega.nz/file/abc#key"
    assert message.link_preview_options.is_disabled and message.parse_mode is None
    assert not sent(admin, *MEDIA)


@pytest.mark.parametrize("payload", ["vid_9999", f"vid_{MAX_ID}"])
async def test_a_video_that_is_not_there_is_told_so_without_an_error(
    admin: Chatter, payload: str
) -> None:
    await admin.say(f"/start {payload}")
    number = payload.removeprefix("vid_")
    assert [m.text for m in sent(admin, "SendMessage")] == [f"Видео №{number} недоступно"]
    assert not sent(admin, *MEDIA)


async def test_a_video_telegram_refuses_is_told_as_unavailable(
    admin: Chatter, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    link_id = await add_link(sessionmaker, url="https://t.me/c/123456/42")
    original = admin.session.make_request

    async def refuse(bot: Any, method: Any, timeout: Any = None) -> Any:
        if type(method).__name__ == "CopyMessage":
            raise TelegramBadRequest(method=method, message="message to copy not found")
        return await original(bot, method, timeout)

    monkeypatch.setattr(admin.session, "make_request", refuse)
    await admin.say(f"/start vid_{link_id}")
    assert f"Видео №{link_id} недоступно" in [m.text for m in sent(admin, "SendMessage")]


async def test_a_customer_gets_nothing_and_is_treated_like_any_unknown_payload(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    link_id = await add_link(sessionmaker, file_id="vf", media_kind="video")
    await client.say(f"/start vid_{link_id}")
    assert not sent(client, *MEDIA)
    texts = [m.text for m in sent(client, "SendMessage", "EditMessageText")]
    assert texts and not any("недоступно" in (t or "") or "Видео №" in (t or "") for t in texts)
    # The payload is kept as the source of the user, like any other unknown one.
    async with sessionmaker() as s:
        row = await s.get(User, USER_ID)
        assert row is not None and row.source == f"vid_{link_id}"


async def test_other_payloads_still_register_the_admin_like_before(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/start vk_october")
    assert not sent(admin, *MEDIA) and "недоступно" not in admin.text()
    assert admin.buttons()  # a normal screen of /start

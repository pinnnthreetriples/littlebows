"""Pagination, alternate Telegram addresses and hostile archive requests."""

from datetime import datetime

import pytest
from aiogram.exceptions import TelegramBadRequest, TelegramNetworkError
from aiogram.methods import CopyMessage, SendVideo
from aiogram.types import Chat, Message

from shop_bot.handlers.user.archive import PER_PAGE
from tests.handlers.archive_helpers import POST, counts, issued, media_calls, reset_rate
from tests.handlers.harness import USER_ID
from tests.handlers.harness_calls import as_plain


def screen_call(client):
    calls = (as_plain(c) for c in reversed(client.session.calls) if hasattr(c, "reply_markup"))
    return next(call for call in calls if call.text == client.text())


def linked_text(screen):
    encoded = screen.text.encode("utf-16-le")
    return [
        (
            encoded[entity.offset * 2 : (entity.offset + entity.length) * 2].decode("utf-16-le"),
            entity.url,
        )
        for entity in screen.entities or []
        if entity.type == "text_link"
    ]


async def test_mixed_archive_pagination_keeps_owned_video_targets_and_utf16_entity_offsets(
    client, sessionmaker
):
    records = []
    for number in range(1, PER_PAGE + 3):
        telegram = number % 2 == 1
        url = f"https://t.me/c/1234567890/{number}" if telegram else f"https://mega.nz/😀/{number}"
        issue_id = await issued(
            sessionmaker, url=url, file_id=f"file-{number}" if telegram else None
        )
        records.append((number, issue_id, url, telegram))
    await client.say("/start")
    await client.tap("📂 Мой архив")
    expected = [
        (f"🎬 Видео №{number}", f"https://t.me/shop_test_bot?start=archive_{issue_id}")
        for number, issue_id, _, telegram in reversed(records[-PER_PAGE:])
        if telegram
    ]
    assert linked_text(screen_call(client)) == expected
    assert "t.me/c/" not in client.text() and "1 / 2" in client.buttons()
    await client.press("▶️")
    second_page = screen_call(client)
    assert second_page.text.endswith("2. https://mega.nz/😀/2\n1. 🎬 Видео №1")
    assert linked_text(second_page) == [
        ("🎬 Видео №1", f"https://t.me/shop_test_bot?start=archive_{records[0][1]}")
    ]
    await client.press("🔄 Обновить")
    assert "2 / 2" in client.buttons()
    assert linked_text(screen_call(client)) == linked_text(second_page)
    assert not media_calls(client)


@pytest.mark.parametrize(
    "source,can_copy",
    [
        ("https://t.me/private_archive/42", True),
        ("https://t.me/+private-invite", False),
        ("https://telegram.me/private_archive/42", False),
        ("https://private_archive.t.me/42", False),
        ("tg://resolve?domain=private_archive", False),
        ("https://www.t.me/c/1234567890/42?single", False),
    ],
)
async def test_all_telegram_source_addresses_are_hidden_including_unsupported_legacy_links(
    client, sessionmaker, source, can_copy
):
    issue_id = await issued(sessionmaker, url=source)
    await client.say("/start")
    await client.tap("📂 Мой архив")
    screen = screen_call(client)
    assert linked_text(screen) == [
        ("🎬 Видео №1", f"https://t.me/shop_test_bot?start=archive_{issue_id}")
    ]
    assert source not in str((screen.text, screen.entities, screen.reply_markup))
    await client.say(f"/start archive_{issue_id}")
    if can_copy:
        (sent,) = media_calls(client)
        assert isinstance(sent, CopyMessage)
        assert (sent.from_chat_id, sent.message_id) == ("@private_archive", 42)
    else:
        assert not media_calls(client)


async def test_spoofed_system_callbacks_cannot_bypass_the_owner_check(client, sessionmaker):
    issue_id = await issued(sessionmaker, user_id=USER_ID + 1, file_id="other-users-file")
    await client.say("/start")
    await client.press_data(f"s:archive_video:{issue_id}")
    foreign_notice = client.alerts()[-1]
    await client.press_data("s:archive_video:9999999")
    assert client.alerts()[-1] == foreign_notice
    for forged in ("s:archive_video:9223372036854775808", "s:archive_video:-1"):
        await client.press_data(forged)
    assert not media_calls(client)
    assert all(
        POST not in notice and "other-users-file" not in notice for notice in client.alerts()
    )


@pytest.mark.parametrize(
    "failure", [TelegramBadRequest, TelegramNetworkError, OSError, TimeoutError]
)
async def test_delivery_failure_has_a_safe_notice_and_a_manual_retry_keeps_the_original_video(
    client, sessionmaker, monkeypatch, failure
):
    issue_id = await issued(sessionmaker, file_id="owned-original-file")
    before = await counts(sessionmaker)
    original = client.session.make_request

    async def refuse(bot, method, timeout=None):
        if isinstance(method, SendVideo):
            if issubclass(failure, TelegramBadRequest | TelegramNetworkError):
                raise failure(method, f"Source unavailable: {POST}")
            raise failure(f"Source unavailable: {POST}")
        return await original(bot, method, timeout)

    monkeypatch.setattr(client.session, "make_request", refuse)
    await client.say(f"/start archive_{issue_id}")
    assert "Не удалось" in client.text()
    assert POST not in client.text() and "Source unavailable" not in client.text()
    assert await counts(sessionmaker) == before
    monkeypatch.setattr(client.session, "make_request", original)
    await reset_rate(sessionmaker)
    await client.say(f"/start archive_{issue_id}")
    (sent,) = media_calls(client)
    assert isinstance(sent, SendVideo) and sent.video == "owned-original-file"
    assert await counts(sessionmaker) == before


async def test_archive_start_in_a_group_never_sends_owned_media(client, sessionmaker):
    issue_id = await issued(sessionmaker, file_id="private-file")
    await client._feed(
        message=Message(
            message_id=1,
            date=datetime.now(),
            chat=Chat(id=-100999, type="supergroup"),
            from_user=client._user(),
            text=f"/start archive_{issue_id}",
        )
    )
    assert not any(isinstance(call, CopyMessage | SendVideo) for call in client.session.calls)
    assert POST not in client.text() and "private-file" not in client.text()

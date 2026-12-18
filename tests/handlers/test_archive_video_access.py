"""An archive link opens one owned video in the bot, never its source channel."""

import pytest
from aiogram.methods import CopyMessage, SendDocument, SendVideo
from sqlalchemy import select

from shop_bot.db.models.shop import User
from tests.handlers.archive_helpers import POST, counts, issued, media_calls, reset_rate
from tests.handlers.harness import USER_ID
from tests.handlers.harness_calls import as_plain


async def test_channel_archive_replaces_source_with_a_link_to_one_owned_issue(client, sessionmaker):
    issue_id = await issued(sessionmaker, file_id="cached-file")
    await client.say("/start")
    await client.tap("📂 Мой архив")
    calls = (as_plain(c) for c in reversed(client.session.calls) if hasattr(c, "reply_markup"))
    screen = next(call for call in calls if call.text == client.text())
    links = [entity.url for entity in screen.entities or [] if entity.type == "text_link"]
    assert links == [f"https://t.me/shop_test_bot?start=archive_{issue_id}"]
    assert "🎬 Видео №1" in client.text()
    visible = str((screen.text, screen.entities, screen.reply_markup))
    assert "t.me/c/" not in visible and "1234567890" not in visible
    assert not media_calls(client)  # opening the list alone never resends a purchase


@pytest.mark.parametrize("kind,method", [("video", SendVideo), ("document", SendDocument)])
async def test_deep_link_delivers_the_same_cached_file_without_choosing_language(
    client, sessionmaker, kind, method
):
    issue_id = await issued(sessionmaker, file_id="owned-file", media_kind=kind)
    client.auto_lang = None
    await client.say(f"/start archive_{issue_id}")
    (sent,) = media_calls(client)
    assert isinstance(sent, method)
    assert getattr(sent, kind) == "owned-file"
    assert sent.protect_content is True
    assert sent.caption == "🎬 Твоё видео" and not sent.caption_entities
    assert "📂 Мой архив" in client.text()
    assert "🇷🇺 Русский" not in client.buttons()
    async with sessionmaker() as session:
        user = await session.get(User, USER_ID)
        assert user is not None and user.source is None


async def test_a_forwarded_deep_link_does_not_grant_the_owners_video_to_another_client(
    client, sessionmaker
):
    issue_id = await issued(sessionmaker, user_id=USER_ID + 1, file_id="someone-elses-file")
    client.auto_lang = None
    await client.say(f"/start archive_{issue_id}")
    foreign_notice = client.text()
    await client.say("/start archive_9999999")
    assert client.text() == foreign_notice
    assert not media_calls(client)
    assert "🇷🇺 Русский" not in client.buttons()


@pytest.mark.parametrize("suffix", ["", "nope", "-1", "0", "1_extra", "1 2", "9" * 100])
async def test_malformed_archive_payload_cannot_become_a_referral_or_language_restart(
    client, sessionmaker, suffix
):
    await issued(sessionmaker, file_id="owned-file")
    client.auto_lang = None
    await client.say(f"/start archive_{suffix}")
    assert not media_calls(client)
    assert "🇷🇺 Русский" not in client.buttons()
    async with sessionmaker() as session:
        user = await session.get(User, USER_ID)
        assert user is not None and user.source is None and user.lang is None


async def test_legacy_uncached_post_is_copied_without_its_caption_or_source_buttons(
    client, sessionmaker
):
    issue_id = await issued(sessionmaker)
    await client.say(f"/start archive_{issue_id}")
    (sent,) = media_calls(client)
    assert isinstance(sent, CopyMessage)
    assert (sent.from_chat_id, sent.message_id) == (-1001234567890, 42)
    assert sent.caption == "🎬 Твоё видео" and sent.caption_entities == []
    assert sent.protect_content is True
    assert sent.reply_markup is None or sent.reply_markup.inline_keyboard == []
    assert POST not in client.text()


async def test_reopening_a_video_cannot_create_a_new_purchase_or_draw_a_new_file(
    client, sessionmaker, monkeypatch
):
    from shop_bot.repos.videos import VideoRepo

    async def must_not_pick(*args, **kwargs):
        raise AssertionError("archive access must not select a new random video")

    issue_id = await issued(sessionmaker, file_id="original-file")
    before = await counts(sessionmaker)
    monkeypatch.setattr(VideoRepo, "pick", must_not_pick)
    await client.say(f"/start archive_{issue_id}")
    await reset_rate(sessionmaker)
    await client.say(f"/start archive_{issue_id}")
    assert [call.video for call in media_calls(client)] == ["original-file", "original-file"]
    assert await counts(sessionmaker) == before


async def test_repeated_immediate_opening_is_rate_limited_without_another_telegram_send(
    client, sessionmaker
):
    issue_id = await issued(sessionmaker, file_id="owned-file")
    await client.say(f"/start archive_{issue_id}")
    await client.say(f"/start archive_{issue_id}")
    assert len(media_calls(client)) == 1
    assert "📂 Мой архив" not in client.text()  # a useful retry notice replaces the screen


async def test_cached_delivery_snapshot_is_used_after_source_changes_and_is_deactivated(
    client, sessionmaker
):
    issue_id = await issued(
        sessionmaker,
        file_id="new-source-file",
        snapshot="reserved-original-file",
        active=False,
        order_status="delivered",
        delivery_status="sent",
    )
    await client.say(f"/start archive_{issue_id}")
    (sent,) = media_calls(client)
    assert isinstance(sent, SendVideo) and sent.video == "reserved-original-file"


@pytest.mark.parametrize("status", ["pending", "sending", "uncertain", "cancelled"])
async def test_an_unreceived_video_is_neither_listed_nor_opened_by_its_id(
    client, sessionmaker, status
):
    issue_id = await issued(
        sessionmaker,
        file_id="not-received-file",
        order_status="cancelled" if status == "cancelled" else "pending",
        delivery_status=status,
    )
    await client.say("/start")
    await client.tap("📂 Мой архив")
    assert "Видео №" not in client.text() and "Купи первое видео" in client.text()
    await client.say(f"/start archive_{issue_id}")
    assert not media_calls(client)


async def test_a_sent_video_of_a_partially_delivered_order_remains_accessible(client, sessionmaker):
    issue_id = await issued(
        sessionmaker,
        file_id="received-file",
        order_status="pending",
        delivery_status="sent",
    )
    await client.say(f"/start archive_{issue_id}")
    (sent,) = media_calls(client)
    assert isinstance(sent, SendVideo) and sent.video == "received-file"
    assert "🎬 Видео №1" in client.text()


async def test_an_external_file_link_keeps_its_existing_archive_representation(
    client, sessionmaker
):
    url = "https://mega.nz/file/bought-video#key"
    await issued(sessionmaker, url=url)
    await client.say("/start")
    await client.tap("📂 Мой архив")
    assert client.text().endswith(f"1. {url}")
    assert not media_calls(client)
    async with sessionmaker() as session:
        assert list(await session.scalars(select(User.source))) == [None]

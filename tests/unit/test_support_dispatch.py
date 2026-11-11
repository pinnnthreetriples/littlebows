import asyncio
from datetime import timedelta
from uuid import uuid4

import pytest
from aiogram.exceptions import (
    TelegramBadRequest,
    TelegramForbiddenError,
    TelegramNetworkError,
    TelegramRetryAfter,
)
from aiogram.methods import SendMessage
from sqlalchemy import select, update

from shop_bot.db.models.shop import User
from shop_bot.db.models.support import (
    SupportMessage,
    SupportOutbox,
    SupportTelegramRef,
    SupportThread,
)
from shop_bot.services.support_dispatch import dispatch_once, now
from tests.handlers.harness import USER_ID
from tests.unit.support_dispatch_fakes import SupportSession, bot_with, configured, queue_reply


async def test_sends_persisted_content_without_copying_source_and_marks_answered(sessionmaker):
    thread_id, message_id, incoming_id = await queue_reply(sessionmaker)
    transport = SupportSession()
    assert await dispatch_once(bot_with(transport), sessionmaker, configured())
    assert not await dispatch_once(bot_with(transport), sessionmaker, configured())
    assert [type(call).__name__ for call in transport.calls] == ["SendMessage"]
    async with sessionmaker() as session:
        row = await session.get(SupportMessage, message_id)
        thread = await session.get(SupportThread, thread_id)
        assert row.visible and thread.waiting_since is None
        assert thread.answered_message_id == incoming_id
        ref = await session.scalar(select(SupportTelegramRef))
        assert ref.message_id == message_id and ref.kind == "reply"


@pytest.mark.parametrize(
    "error,status",
    [
        (
            TelegramNetworkError(method=SendMessage(chat_id=USER_ID, text="x"), message="timeout"),
            "unknown",
        ),
        (
            TelegramBadRequest(method=SendMessage(chat_id=USER_ID, text="x"), message="bad file"),
            "failed",
        ),
        (
            TelegramForbiddenError(
                method=SendMessage(chat_id=USER_ID, text="x"), message="blocked"
            ),
            "failed",
        ),
        (
            TelegramRetryAfter(
                method=SendMessage(chat_id=USER_ID, text="x"), message="retry", retry_after=60
            ),
            "retry_wait",
        ),
    ],
)
async def test_error_does_not_pretend_delivery_or_retry_ambiguous_results(
    sessionmaker, error, status
):
    thread_id, message_id, _ = await queue_reply(sessionmaker)
    transport = SupportSession([error])
    await dispatch_once(bot_with(transport), sessionmaker, configured())
    assert not await dispatch_once(bot_with(transport), sessionmaker, configured())
    assert len(transport.calls) == 1
    async with sessionmaker() as session:
        outbox = await session.scalar(select(SupportOutbox))
        assert outbox.state == status and outbox.attempts == 1
        assert not (await session.get(SupportMessage, message_id)).visible
        assert (await session.get(SupportThread, thread_id)).waiting_since is not None
        assert (await session.get(User, USER_ID)).blocked == isinstance(
            error, TelegramForbiddenError
        )
        if status == "retry_wait":
            assert outbox.next_attempt_at >= now() + timedelta(seconds=58)


async def test_expired_inflight_job_becomes_unknown_and_does_not_send(sessionmaker):
    await queue_reply(sessionmaker)
    async with sessionmaker() as session:
        await session.execute(
            update(SupportOutbox).values(
                state="sending", lease_token=uuid4().hex, lease_until=now() - timedelta(seconds=1)
            )
        )
        await session.commit()
    transport = SupportSession()
    assert not await dispatch_once(bot_with(transport), sessionmaker, configured())
    assert transport.calls == []
    async with sessionmaker() as session:
        assert (await session.scalar(select(SupportOutbox))).state == "unknown"


async def test_revoked_admin_cannot_send_already_confirmed_answer(sessionmaker):
    await queue_reply(sessionmaker)
    config = configured()
    config.admin_ids = ()
    transport = SupportSession()
    assert await dispatch_once(bot_with(transport), sessionmaker, config)
    assert transport.calls == []
    async with sessionmaker() as session:
        assert (await session.scalar(select(SupportOutbox))).state == "cancelled"


async def test_label_retry_does_not_block_real_answer_or_waiting_cursor(sessionmaker):
    thread_id, message_id, _ = await queue_reply(sessionmaker, label=True)
    failure = TelegramRetryAfter(
        method=SendMessage(chat_id=USER_ID, text="x"), message="retry", retry_after=60
    )
    transport = SupportSession([failure])
    bot = bot_with(transport)
    await dispatch_once(bot, sessionmaker, configured())
    await dispatch_once(bot, sessionmaker, configured())
    async with sessionmaker() as session:
        assert (await session.get(SupportMessage, message_id)).visible
        assert (await session.get(SupportThread, thread_id)).waiting_since is None
        jobs = list((await session.scalars(select(SupportOutbox).order_by(SupportOutbox.id))).all())
        assert [row.state for row in jobs] == ["retry_wait", "sent"]


async def test_concurrent_workers_claim_one_api_operation(filedb):
    await queue_reply(filedb)
    transport = SupportSession()
    bot = bot_with(transport)
    results = await asyncio.gather(*(dispatch_once(bot, filedb, configured()) for _ in range(2)))
    assert sorted(results) == [False, True]
    assert len(transport.calls) == 1


async def test_delivery_does_not_answer_new_message_or_late_album_element(sessionmaker):
    thread_id, message_id, incoming_id = await queue_reply(sessionmaker)
    async with sessionmaker() as session:
        incoming = await session.get(SupportMessage, incoming_id)
        incoming.version += 1
        await session.commit()
    await dispatch_once(bot_with(SupportSession()), sessionmaker, configured())
    async with sessionmaker() as session:
        thread = await session.get(SupportThread, thread_id)
        assert thread.waiting_since is not None
        assert thread.answered_message_id == incoming_id
        assert (await session.get(SupportMessage, message_id)).visible


async def test_album_api_result_records_all_telegram_references(sessionmaker):
    payload = {
        "type": "album",
        "items": [
            {"type": "photo", "media": "saved-photo", "caption": "A"},
            {"type": "video", "media": "saved-video", "caption": "B"},
        ],
    }
    await queue_reply(sessionmaker, payload)
    transport = SupportSession()
    await dispatch_once(bot_with(transport), sessionmaker, configured())
    assert type(transport.calls[0]).__name__ == "SendMediaGroup"
    async with sessionmaker() as session:
        refs = list((await session.scalars(select(SupportTelegramRef))).all())
        assert len(refs) == 2

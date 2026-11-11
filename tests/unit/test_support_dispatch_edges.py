from datetime import timedelta
from types import SimpleNamespace
from uuid import uuid4

import pytest
from aiogram.exceptions import TelegramBadRequest, TelegramNetworkError, TelegramRetryAfter
from aiogram.methods import EditMessageText, SendMessage
from aiohttp import ClientConnectorError
from sqlalchemy import select, update
from sqlalchemy.exc import OperationalError

from shop_bot.db.models.support import (
    SupportDraft,
    SupportMessage,
    SupportOutbox,
    SupportTelegramRef,
    SupportThread,
)
from shop_bot.repos.support_dispatch import SupportDispatchRepo
from shop_bot.services.support_dispatch import classify, dispatch_once, now
from tests.handlers.harness import ADMIN_ID, USER_ID
from tests.unit.support_dispatch_fakes import SupportSession, bot_with, configured, queue_reply


def test_only_proven_connection_failure_can_retry_a_network_error():
    error = TelegramNetworkError(method=SendMessage(chat_id=USER_ID, text="x"), message="network")
    assert classify(error, 1)[0] == "unknown"
    error.__cause__ = ClientConnectorError(
        SimpleNamespace(ssl=True, host="localhost", port=1), OSError("connect failed")
    )
    state, _, retry_at = classify(error, 1)
    assert state == "retry_wait" and retry_at > now()
    assert classify(error, 6)[0] == "failed"
    rejected = TelegramRetryAfter(method=error.method, message="retry", retry_after=1)
    assert classify(rejected, 6)[0] == "failed"


@pytest.mark.parametrize(
    "kind", ["photo", "video", "document", "audio", "voice", "sticker", "video_note"]
)
async def test_all_media_types_send_saved_file_id(sessionmaker, kind):
    await queue_reply(sessionmaker, {"type": kind, "file_id": "saved-file", "caption": "caption"})
    transport = SupportSession()
    await dispatch_once(bot_with(transport), sessionmaker, configured())
    assert getattr(transport.calls[0], kind) == "saved-file"
    async with sessionmaker() as session:
        assert (await session.scalar(select(SupportOutbox))).state == "sent"


async def test_successful_api_followed_by_database_failure_is_not_blindly_repeated(
    sessionmaker, monkeypatch
):
    await queue_reply(sessionmaker)
    original = SupportDispatchRepo.sent

    async def broken(*args):
        raise OperationalError("write", {}, RuntimeError("disk unavailable"))

    monkeypatch.setattr(SupportDispatchRepo, "sent", broken)
    transport = SupportSession()
    with pytest.raises(OperationalError):
        await dispatch_once(bot_with(transport), sessionmaker, configured())
    monkeypatch.setattr(SupportDispatchRepo, "sent", original)
    async with sessionmaker() as session:
        await session.execute(
            update(SupportOutbox).values(lease_until=now() - timedelta(seconds=1))
        )
        await session.commit()
    assert not await dispatch_once(bot_with(transport), sessionmaker, configured())
    assert len(transport.calls) == 1
    async with sessionmaker() as session:
        assert (await session.scalar(select(SupportOutbox))).state == "unknown"


async def test_new_question_arriving_during_send_stays_waiting(sessionmaker):
    thread_id, _, incoming_id = await queue_reply(sessionmaker)

    class UpdatingSession(SupportSession):
        async def make_request(self, bot, method, timeout=None):
            async with sessionmaker() as session:
                newer = SupportMessage(
                    thread_id=thread_id,
                    direction="in",
                    author_id=USER_ID,
                    kind="text",
                    text="Another question",
                    visible=True,
                )
                session.add(newer)
                await session.flush()
                thread = await session.get(SupportThread, thread_id)
                thread.last_client_message_id = newer.id
                await session.commit()
            return await super().make_request(bot, method, timeout)

    await dispatch_once(bot_with(UpdatingSession()), sessionmaker, configured())
    async with sessionmaker() as session:
        thread = await session.get(SupportThread, thread_id)
        assert thread.waiting_since is not None
        assert thread.last_client_message_id > incoming_id == thread.answered_message_id


async def test_notification_deep_link_and_current_destination_are_checked(sessionmaker):
    thread_id, _, _ = await queue_reply(sessionmaker)
    async with sessionmaker() as session:
        await session.execute(update(SupportOutbox).values(state="cancelled"))
        session.add(
            SupportOutbox(
                thread_id=thread_id,
                kind="notify",
                recipient_id=ADMIN_ID,
                operation_key=uuid4().hex,
                payload={"type": "notify"},
                next_attempt_at=now(),
            )
        )
        await session.commit()
    transport = SupportSession()
    await dispatch_once(bot_with(transport), sessionmaker, configured())
    sent = transport.calls[-1]
    assert sent.reply_markup.inline_keyboard[0][0].url.endswith(f"?start=support_{thread_id}")
    async with sessionmaker() as session:
        assert (await session.scalar(select(SupportTelegramRef))).kind == "notify"
        session.add(
            SupportOutbox(
                thread_id=thread_id,
                kind="notify",
                recipient_id=ADMIN_ID,
                operation_key=uuid4().hex,
                payload={"type": "notify"},
                next_attempt_at=now(),
            )
        )
        await session.commit()
    config = configured()
    config.admin_chat_id = -100123
    count = len(transport.calls)
    await dispatch_once(bot_with(transport), sessionmaker, config)
    assert len(transport.calls) == count


async def test_expired_unconfirmed_draft_is_pruned_even_without_pending_jobs(sessionmaker):
    thread_id, _, _ = await queue_reply(sessionmaker)
    async with sessionmaker() as session:
        session.add(
            SupportDraft(
                thread_id=thread_id,
                admin_id=ADMIN_ID,
                lease_token=uuid4().hex,
                token=uuid4().hex,
                content={"type": "text", "text": "secret draft"},
                expires_at=now() - timedelta(seconds=1),
            )
        )
        await session.execute(update(SupportOutbox).values(state="sent"))
        await session.commit()
    assert not await dispatch_once(bot_with(SupportSession()), sessionmaker, configured())
    async with sessionmaker() as session:
        assert await session.scalar(select(SupportDraft)) is None


async def queue_notification(maker, thread_id, first=False):
    async with maker() as session:
        session.add(
            SupportOutbox(
                thread_id=thread_id,
                kind="notify",
                recipient_id=ADMIN_ID,
                operation_key=uuid4().hex,
                payload={"type": "notify", "first": first},
                next_attempt_at=now(),
            )
        )
        await session.commit()


class NotificationSession(SupportSession):
    edit_error = None

    async def make_request(self, bot, method, timeout=None):
        if isinstance(method, EditMessageText) and self.edit_error is not None:
            self.calls.append(method)
            raise self.edit_error
        return await super().make_request(bot, method, timeout)


@pytest.mark.parametrize("failure", ["none", "deleted", "timeout", "not_modified"])
async def test_notifications_update_existing_preview_and_handle_edit_failures(
    sessionmaker, failure
):
    thread_id, _, _ = await queue_reply(sessionmaker)
    async with sessionmaker() as session:
        await session.execute(update(SupportOutbox).values(state="cancelled"))
        await session.commit()
    transport = NotificationSession()
    bot = bot_with(transport)
    await queue_notification(sessionmaker, thread_id, first=True)
    await dispatch_once(bot, sessionmaker, configured())
    async with sessionmaker() as session:
        newer = SupportMessage(
            thread_id=thread_id,
            direction="in",
            author_id=USER_ID,
            kind="text",
            text="Extra question",
            visible=True,
        )
        session.add(newer)
        await session.flush()
        thread = await session.get(SupportThread, thread_id)
        thread.last_client_message_id = newer.id
        await session.commit()
    method = EditMessageText(chat_id=ADMIN_ID, message_id=100, text="notification")
    if failure in ("deleted", "not_modified"):
        reason = "message to edit not found" if failure == "deleted" else "message is not modified"
        transport.edit_error = TelegramBadRequest(method=method, message=reason)
    elif failure == "timeout":
        transport.edit_error = TelegramNetworkError(method=method, message="timeout")
    await queue_notification(sessionmaker, thread_id)
    await dispatch_once(bot, sessionmaker, configured())
    edits = [call for call in transport.calls if isinstance(call, EditMessageText)]
    assert len(edits) == 1 and "Ожидают ответа: 2" in edits[0].text
    assert "Extra question" in edits[0].text
    sent = [call for call in transport.calls if isinstance(call, SendMessage)]
    assert len(sent) == (2 if failure == "deleted" else 1)
    async with sessionmaker() as session:
        refs = list((await session.scalars(select(SupportTelegramRef))).all())
        assert len(refs) == (2 if failure == "deleted" else 1)
        latest = await session.scalar(select(SupportOutbox).order_by(SupportOutbox.id.desc()))
        assert latest.state == ("retry_wait" if failure == "timeout" else "sent")

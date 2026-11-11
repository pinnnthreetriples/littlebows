"""Support acceptance, reservations and confirmations are durable domain operations."""

from datetime import UTC, datetime, timedelta

import pytest
from aiogram.types import Chat, Message, PhotoSize, User

from shop_bot.config import Settings
from shop_bot.db.models.support import SupportOutbox
from shop_bot.repos.uow import Uow
from shop_bot.services import support, support_admin
from shop_bot.services.errors import Notice
from tests.handlers.harness import TEST_TOKEN

ADMIN = 42
CLIENT = 101


def config(**kwargs) -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN, 43), **kwargs)


def message(number: int, text: str = "Question", *, album: str | None = None) -> Message:
    body = {"text": text}
    if album:
        body = {
            "media_group_id": album,
            "photo": [
                PhotoSize(file_id=f"f{number}", file_unique_id=f"u{number}", width=1, height=1)
            ],
        }
    return Message(
        message_id=number,
        date=datetime.now(UTC),
        chat=Chat(id=CLIENT, type="private"),
        from_user=User(id=CLIENT, first_name="Client", is_bot=False),
        **body,
    )


async def test_acceptance_deduplicates_events_but_not_repeated_words(uow: Uow):
    first = await support.accept(uow, config(), message(1), CLIENT)
    duplicate = await support.accept(uow, config(), message(1), CLIENT)
    second = await support.accept(uow, config(), message(2), CLIENT)
    assert first.id == duplicate.id != second.id
    assert len(await uow.support.history(first.thread_id)) == 2
    assert await uow.support.telegram_ref(0, CLIENT, 1) is not None


async def test_album_is_one_record_and_deduplicates_each_attachment(uow: Uow):
    first = await support.accept(uow, config(support_minute_limit=1), message(1, album="g"), CLIENT)
    second = await support.accept(
        uow, config(support_minute_limit=1), message(2, album="g"), CLIENT
    )
    await support.accept(uow, config(), message(2, album="g"), CLIENT)
    assert second.id == first.id
    assert len(await uow.support.attachments(first.id)) == 2
    with pytest.raises(Notice, match="много сообщений"):
        await support.receive(uow, config(support_minute_limit=1), message(3), CLIENT)


async def test_preview_cannot_answer_new_activity_without_review(uow: Uow):
    incoming = await support.accept(uow, config(), message(1), CLIENT)
    token = await support_admin.acquire(uow, config(), incoming.thread_id, ADMIN)
    draft = await support_admin.draft(
        uow, config(), incoming.thread_id, ADMIN, token, message(2, "Answer")
    )
    await uow.commit()
    latest = await support.accept(uow, config(), message(3, "More detail"), CLIENT)
    with pytest.raises(Notice, match="изменения"):
        await support_admin.confirm(uow, config(), draft.id, ADMIN, token)
    await support_admin.review(uow, config(), draft.id, ADMIN, token)
    outgoing = await support_admin.confirm(uow, config(), draft.id, ADMIN, token)
    repeated = await support_admin.confirm(uow, config(), draft.id, ADMIN, token)
    assert outgoing.id == repeated.id
    assert outgoing.reply_to_client_message_id == latest.id
    assert not outgoing.visible
    jobs = await uow.support.outbox(outgoing.id)
    assert len(jobs) == 2
    assert all(job.payload["seen_client_version"] == latest.version for job in jobs)
    thread = await uow.support.get_thread(incoming.thread_id)
    assert thread.waiting_since is not None


async def test_takeover_invalidates_old_draft_and_preserves_history(uow: Uow):
    incoming = await support.accept(uow, config(), message(1), CLIENT)
    token = await support_admin.acquire(uow, config(), incoming.thread_id, ADMIN)
    draft = await support_admin.draft(uow, config(), incoming.thread_id, ADMIN, token, message(2))
    with pytest.raises(Notice, match="уже в работе"):
        await support_admin.acquire(uow, config(), incoming.thread_id, 43)
    await support_admin.acquire(uow, config(), incoming.thread_id, 43, takeover=True)
    with pytest.raises(Notice, match="Резерв"):
        await support_admin.confirm(uow, config(), draft.id, ADMIN, token)
    assert len(await uow.support.history(incoming.thread_id)) == 1


async def test_closed_album_reopens_and_notifies_after_previous_notice_sent(uow: Uow):
    first = await support.accept(uow, config(), message(1, album="g"), CLIENT)
    from sqlalchemy import select

    for job in (await uow.session.scalars(select(SupportOutbox))).all():
        job.state = "sent"
    await support_admin.close(uow, config(), first.thread_id, ADMIN, confirm=True)
    await uow.commit()
    await support.accept(uow, config(), message(2, album="g"), CLIENT)
    assert await uow.support.count_waiting() == 1
    thread = await uow.support.get_thread(first.thread_id)
    assert not thread.closed


async def test_unknown_delivery_needs_explicit_confirmation_and_audited_cancel(uow: Uow):
    incoming = await support.accept(uow, config(), message(1), CLIENT)
    token = await support_admin.acquire(uow, config(), incoming.thread_id, ADMIN)
    draft = await support_admin.draft(uow, config(), incoming.thread_id, ADMIN, token, message(2))
    answer = await support_admin.confirm(uow, config(), draft.id, ADMIN, token)
    jobs = await uow.support.outbox(answer.id)
    jobs[-1].state = "unknown"
    await uow.flush()
    with pytest.raises(Notice, match="риском дубля"):
        await support_admin.retry(uow, config(), jobs[-1].id, ADMIN)
    await support_admin.cancel(uow, config(), jobs[-1].id, ADMIN)
    await uow.refresh(jobs[-1])
    assert jobs[-1].state == "cancelled"


async def test_expired_or_revoked_draft_cannot_send(uow: Uow):
    incoming = await support.accept(uow, config(), message(1), CLIENT)
    token = await support_admin.acquire(uow, config(), incoming.thread_id, ADMIN)
    draft = await support_admin.draft(uow, config(), incoming.thread_id, ADMIN, token, message(2))
    draft.expires_at = datetime.now(UTC).replace(tzinfo=None) - timedelta(seconds=1)
    await uow.commit()
    with pytest.raises(Notice, match="истёк"):
        await support_admin.confirm(uow, config(), draft.id, ADMIN, token)
    assert await uow.support.history(incoming.thread_id, client=True) == [incoming]


async def test_album_waits_for_quiet_period_before_confirmation(uow: Uow, monkeypatch):
    from shop_bot.services import support_drafts

    first = datetime.now(UTC).replace(tzinfo=None)
    monkeypatch.setattr(support_drafts, "utcnow", lambda: first)
    incoming = await support.accept(uow, config(), message(1), CLIENT)
    token = await support_admin.acquire(uow, config(), incoming.thread_id, ADMIN)
    draft = await support_admin.draft(
        uow, config(), incoming.thread_id, ADMIN, token, message(2, album="answer-album")
    )
    with pytest.raises(Notice, match="собирается"):
        await support_admin.confirm(uow, config(), draft.id, ADMIN, token)
    monkeypatch.setattr(support_drafts, "utcnow", lambda: first + timedelta(seconds=2))
    await support_admin.draft(
        uow, config(), incoming.thread_id, ADMIN, token, message(3, album="answer-album")
    )
    monkeypatch.setattr(support_drafts, "utcnow", lambda: first + timedelta(seconds=3))
    answer = await support_admin.confirm(uow, config(), draft.id, ADMIN, token)
    assert answer.kind == "album"
    jobs = await uow.support.outbox(answer.id)
    assert len(jobs[-1].payload["items"]) == 2

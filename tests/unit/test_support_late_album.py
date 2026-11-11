"""Late operator album elements append one answer only after an explicit new preview."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from shop_bot.db.models.support import SupportOutbox
from shop_bot.repos.uow import Uow
from shop_bot.services import support, support_admin, support_drafts
from shop_bot.services.errors import Notice
from tests.unit.test_support_core import ADMIN, CLIENT, config, message


async def test_late_operator_album_requires_confirm_and_does_not_resend_sent_part(
    uow: Uow, monkeypatch
):
    first = datetime.now(UTC).replace(tzinfo=None)
    monkeypatch.setattr(support_drafts, "utcnow", lambda: first)
    incoming = await support.accept(uow, config(), message(1), CLIENT)
    token = await support_admin.acquire(uow, config(), incoming.thread_id, ADMIN)
    draft = await support_admin.draft(
        uow, config(), incoming.thread_id, ADMIN, token, message(2, album="operator-album")
    )
    monkeypatch.setattr(support_drafts, "utcnow", lambda: first + timedelta(seconds=2))
    original = await support_admin.confirm(uow, config(), draft.id, ADMIN, token)
    old_jobs = await uow.support.outbox(original.id)
    for job in old_jobs:
        job.state = "sent"
    original.visible = True
    await uow.commit()
    monkeypatch.setattr(support_drafts, "utcnow", lambda: first + timedelta(seconds=8))
    updated_draft = await support_admin.draft(
        uow, config(), incoming.thread_id, ADMIN, token, message(3, album="operator-album")
    )
    assert updated_draft.id == draft.id
    assert updated_draft.message_id == original.id
    assert len(await uow.support.attachments(original.id)) == 1
    assert len(await uow.support.outbox(original.id)) == 2
    appended = await support_admin.confirm(uow, config(), draft.id, ADMIN, token)
    assert appended.id == original.id
    jobs = await uow.support.outbox(original.id)
    assert len(jobs) == 3
    assert jobs[-1].payload["_source_ids"] == [3]
    assert jobs[-1].payload["file_id"] == "f3"
    assert jobs[1].payload["file_id"] == "f2" and jobs[1].state == "sent"
    assert len(await uow.support.attachments(original.id)) == 2
    await support_admin.confirm(uow, config(), draft.id, ADMIN, token)
    assert len(await uow.support.outbox(original.id)) == 3
    outgoing = [
        row for row in await uow.support.history(original.thread_id) if row.direction == "out"
    ]
    assert [row.id for row in outgoing] == [original.id]


async def test_late_album_confirmation_still_checks_new_client_activity(uow: Uow, monkeypatch):
    first = datetime.now(UTC).replace(tzinfo=None)
    monkeypatch.setattr(support_drafts, "utcnow", lambda: first)
    incoming = await support.accept(uow, config(), message(1), CLIENT)
    token = await support_admin.acquire(uow, config(), incoming.thread_id, ADMIN)
    draft = await support_admin.draft(
        uow, config(), incoming.thread_id, ADMIN, token, message(2, album="late")
    )
    monkeypatch.setattr(support_drafts, "utcnow", lambda: first + timedelta(seconds=2))
    row = await support_admin.confirm(uow, config(), draft.id, ADMIN, token)
    await uow.commit()
    monkeypatch.setattr(support_drafts, "utcnow", lambda: first + timedelta(seconds=8))
    await support_admin.draft(
        uow, config(), incoming.thread_id, ADMIN, token, message(3, album="late")
    )
    await support.accept(uow, config(), message(4, "New question"), CLIENT)
    with pytest.raises(Notice, match="изменения"):
        await support_admin.confirm(uow, config(), draft.id, ADMIN, token)
    assert len(await uow.support.attachments(row.id)) == 1
    assert (
        len(
            (
                await uow.session.scalars(
                    select(SupportOutbox).where(SupportOutbox.message_id == row.id)
                )
            ).all()
        )
        == 2
    )

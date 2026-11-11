"""History cursors, persistent Telegram references and the operators' shared queue."""

from datetime import UTC, datetime

from shop_bot.db.models.support import SupportMessage, SupportTelegramRef
from shop_bot.repos.uow import Uow


async def _thread(uow: Uow, user_id: int):
    await uow.users.touch(user_id, None, "Клиент", None)
    thread = await uow.support.thread_for_user(user_id, create=True)
    assert thread is not None
    return thread


def _message(thread_id: int, text: str, visible: bool = True) -> SupportMessage:
    return SupportMessage(
        thread_id=thread_id,
        direction="in" if visible else "out",
        author_id=7,
        kind="text",
        text=text,
        entities=[],
        visible=visible,
    )


async def test_thread_creation_is_idempotent(uow: Uow) -> None:
    assert await uow.support.thread_for_user(7) is None
    thread = await _thread(uow, 7)
    again = await uow.support.thread_for_user(7, create=True)
    assert again is not None
    assert thread.id == again.id


async def test_cursor_does_not_move_when_a_new_message_arrives(uow: Uow) -> None:
    thread = await _thread(uow, 7)
    messages = [_message(thread.id, str(i)) for i in range(5)]
    for message in messages:
        uow.add(message)
    await uow.flush()
    first = await uow.support.history(thread.id, limit=2)
    assert [m.text for m in first] == ["4", "3"]
    uow.add(_message(thread.id, "new"))
    await uow.flush()
    previous = await uow.support.history(thread.id, before=first[-1].id, limit=2)
    assert [m.text for m in previous] == ["2", "1"]


async def test_client_history_hides_unconfirmed_outgoing_answers(uow: Uow) -> None:
    thread = await _thread(uow, 7)
    uow.add(_message(thread.id, "question"))
    reply = _message(thread.id, "not sent yet", visible=False)
    uow.add(reply)
    await uow.flush()
    assert len(await uow.support.history(thread.id)) == 2
    assert [m.text for m in await uow.support.history(thread.id, client=True)] == ["question"]
    reply.visible = True
    await uow.flush()
    assert len(await uow.support.history(thread.id, client=True)) == 2


async def test_queue_uses_answer_boundary_not_last_outgoing_message(uow: Uow) -> None:
    thread = await _thread(uow, 7)
    thread.last_client_message_id = 9
    thread.answered_message_id = 7
    thread.waiting_since = datetime.now(UTC).replace(tzinfo=None)
    await uow.flush()
    assert await uow.support.count_waiting() == 1
    assert [t.id for t in await uow.support.list_threads()] == [thread.id]
    thread.answered_message_id = 9
    thread.waiting_since = None
    await uow.flush()
    assert await uow.support.count_waiting() == 0
    assert [t.id for t in await uow.support.list_threads("answered")] == [thread.id]
    thread.last_client_message_id = 10
    thread.waiting_since = datetime.now(UTC).replace(tzinfo=None)
    await uow.flush()
    assert await uow.support.count_waiting() == 1
    thread.closed = True
    thread.closed_message_id = 10
    await uow.flush()
    assert await uow.support.count_waiting() == 0
    assert [t.id for t in await uow.support.list_threads("closed")] == [thread.id]


async def test_history_isolated_between_threads_and_ref_survives_commit(uow: Uow) -> None:
    mine = await _thread(uow, 7)
    other = await _thread(uow, 8)
    message = _message(mine.id, "mine")
    uow.add(message)
    uow.add(_message(other.id, "other"))
    await uow.flush()
    uow.add(
        SupportTelegramRef(
            bot_id=1,
            chat_id=7,
            telegram_message_id=555,
            thread_id=mine.id,
            message_id=message.id,
            kind="content",
        )
    )
    await uow.commit()
    assert [m.text for m in await uow.support.history(mine.id)] == ["mine"]
    ref = await uow.support.telegram_ref(1, 7, 555)
    assert ref is not None and ref.thread_id == mine.id
    assert await uow.support.telegram_ref(1, 8, 555) is None


async def test_late_album_element_reopens_queue_without_new_message_id(uow: Uow) -> None:
    thread = await _thread(uow, 7)
    thread.last_client_message_id = thread.answered_message_id = 11
    thread.waiting_since = datetime.now(UTC).replace(tzinfo=None)
    await uow.flush()
    assert await uow.support.count_waiting() == 1


async def test_admin_read_cursor_never_moves_backwards(uow: Uow) -> None:
    from shop_bot.db.models.support import SupportAdminRead

    thread = await _thread(uow, 7)
    await uow.support.mark_read(thread.id, 3, 20)
    await uow.support.mark_read(thread.id, 3, 10)
    row = await uow.session.get(SupportAdminRead, (thread.id, 3))
    assert row is not None and row.message_id == 20


async def test_health_separates_delivery_failures_and_all_target_notification_failure(
    uow: Uow,
) -> None:
    from datetime import timedelta

    from shop_bot.db.models.support import SupportOutbox

    thread = await _thread(uow, 7)
    other = await _thread(uow, 8)
    created = datetime.now(UTC).replace(tzinfo=None) - timedelta(minutes=5)
    records = [
        (thread.id, 1, "notify", "failed"),
        (thread.id, 2, "notify", "failed"),
        (other.id, 1, "notify", "failed"),
        (other.id, 2, "notify", "sent"),
        (thread.id, 7, "reply", "pending"),
        (other.id, 8, "reply", "unknown"),
    ]
    for index, (thread_id, recipient_id, kind, state) in enumerate(records):
        uow.add(
            SupportOutbox(
                thread_id=thread_id,
                recipient_id=recipient_id,
                kind=kind,
                operation_key=f"health:{index}",
                payload={},
                state=state,
                created_at=created,
            )
        )
    await uow.flush()
    result = await uow.support.health()
    assert result["pending"] == 1 and result["unknown"] == 1 and result["failed"] == 3
    assert result["failed_notifications"] == 3
    assert result["oldest_pending_at"] == created
    assert result["all_notifications_failed_threads"] == 1
    uow.add(
        SupportOutbox(
            thread_id=thread.id,
            recipient_id=1,
            kind="notify",
            state="sent",
            operation_key="health:recovery",
            payload={},
        )
    )
    await uow.flush()
    assert (await uow.support.health())["all_notifications_failed_threads"] == 0


async def test_empty_queue_health_has_zero_counts_and_no_oldest_timestamp(uow: Uow) -> None:
    result = await uow.support.health()
    assert result["pending"] == result["failed_notifications"] == 0
    assert result["oldest_pending_at"] is None


async def test_client_sees_only_sent_album_sources_even_when_file_id_repeats(uow: Uow) -> None:
    from shop_bot.db.models.support import SupportAttachment, SupportOutbox

    thread = await _thread(uow, 7)
    row = _message(thread.id, "", visible=False)
    row.visible = True
    uow.add(row)
    await uow.flush()
    for index, caption in enumerate(["sent caption", "private pending caption"]):
        uow.add(
            SupportAttachment(
                message_id=row.id,
                position=index,
                source_message_id=101 + index,
                kind="photo",
                file_id="same_file",
                caption=caption,
            )
        )
    for source, state in [(101, "sent"), (102, "pending")]:
        uow.add(
            SupportOutbox(
                thread_id=thread.id,
                message_id=row.id,
                kind="reply",
                recipient_id=7,
                operation_key=f"album:{source}",
                state=state,
                payload={
                    "type": "photo",
                    "role": "content",
                    "file_id": "same_file",
                    "_source_ids": [source],
                },
            )
        )
    await uow.flush()
    assert len(await uow.support.attachments(row.id)) == 2
    visible = await uow.support.attachments(row.id, client=True)
    assert [item.caption for item in visible] == ["sent caption"]


async def test_legacy_attachment_delivery_matches_album_files_and_ignores_labels(uow: Uow) -> None:
    from shop_bot.db.models.support import SupportAttachment, SupportOutbox

    thread = await _thread(uow, 7)
    row = _message(thread.id, "", visible=False)
    row.visible = True
    uow.add(row)
    await uow.flush()
    for index, file_id in enumerate(["sent_file", "hidden_file"]):
        uow.add(
            SupportAttachment(
                message_id=row.id,
                position=index,
                kind="photo",
                file_id=file_id,
            )
        )
    for index, (role, file_id) in enumerate([("content", "sent_file"), ("label", "hidden_file")]):
        uow.add(
            SupportOutbox(
                thread_id=thread.id,
                message_id=row.id,
                kind="reply",
                recipient_id=7,
                operation_key=f"legacy:{index}",
                state="sent",
                payload={"type": "album", "role": role, "items": [{"media": file_id}]},
            )
        )
    await uow.flush()
    visible = await uow.support.attachments(row.id, client=True)
    assert [item.file_id for item in visible] == ["sent_file"]

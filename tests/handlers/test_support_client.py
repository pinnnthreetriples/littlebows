"""Client history is durable, bounded in previews and complete when explicitly opened."""

from datetime import datetime

from aiogram.types import Chat, Contact, Message, MessageEntity, User

from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID, Chatter


async def _write(client: Chatter) -> None:
    await client.say("/start")
    await client.tap("💬 Поддержка")
    await client.press("✍️ Задать вопрос")


async def _messages(maker):
    async with maker() as session:
        uow = Uow(session)
        thread = await uow.support.thread_for_user(USER_ID)
        return await uow.support.history(thread.id, client=True) if thread else []


async def test_history_cursors_keep_older_page_stable_when_new_messages_arrive(
    client: Chatter,
    sessionmaker,
) -> None:
    await _write(client)
    for number in range(12):
        await client.say(f"question-{number:02}", message_id=1000 + number)
    await client.press("✅ Готово")
    assert "question-11" in client.text() and "question-00" not in client.text()
    await client.press("📜 История")
    previous = client.callback_for("Предыдущие сообщения")
    assert "question-02" in client.text() and "question-01" not in client.text()
    await client.press("✍️ Задать вопрос")
    await client.say("question-12", message_id=1012)
    await client.press_data(previous)
    assert "question-00" in client.text() and "question-01" in client.text()
    assert "question-02" not in client.text()
    await client.press("К последним")
    assert "question-12" in client.text()
    assert len(await _messages(sessionmaker)) == 10  # bounded default history query


async def test_long_text_is_preserved_with_entities_and_opened_without_truncation(
    client: Chatter,
    sessionmaker,
) -> None:
    await _write(client)
    text = "bold" + "a" * 4092
    entities = [MessageEntity(type="bold", offset=0, length=4)]
    await client.say(text, entities=entities, message_id=909)
    assert not any(
        type(call).__name__ == "DeleteMessage" and call.message_id == 909
        for call in client.session.calls
    )
    await client.press("✅ Готово")
    assert len(client.text()) < 1000
    (row,) = await _messages(sessionmaker)
    await client.press_data(SysCb(name="support_entry", arg=row.id).pack())
    await client.press("Открыть полный текст")
    sent = [call for call in client.session.calls if type(call).__name__ == "SendMessage"][-1]
    assert sent.text == text
    assert sent.entities == entities
    assert sent.parse_mode is None


async def test_saved_photo_can_be_reopened_without_copying_source_message(
    client: Chatter,
    sessionmaker,
) -> None:
    await _write(client)
    await client.send_photo("support-picture")
    await client.press("✅ Готово")
    (row,) = await _messages(sessionmaker)
    await client.press_data(SysCb(name="support_entry", arg=row.id).pack())
    await client.press("Открыть вложение #1")
    photos = [call for call in client.session.calls if type(call).__name__ == "SendPhoto"]
    assert photos[-1].photo == "support-picture"
    assert not any(type(call).__name__ == "CopyMessage" for call in client.session.calls)


async def test_unsupported_contact_is_not_accepted_or_deleted(
    client: Chatter, sessionmaker
) -> None:
    await _write(client)
    message = Message(
        message_id=777,
        date=datetime.now(),
        chat=Chat(id=USER_ID, type="private"),
        from_user=User(id=USER_ID, is_bot=False, first_name="Tester"),
        contact=Contact(phone_number="123", first_name="Private"),
    )
    await client._feed(message=message)
    assert "Сообщение не принято" in client.text()
    assert not await _messages(sessionmaker)
    assert not any(
        type(call).__name__ == "DeleteMessage" and call.message_id == 777
        for call in client.session.calls
    )


async def test_disabled_support_refuses_new_and_already_open_input(
    client: Chatter,
    sessionmaker,
    config,
) -> None:
    await _write(client)
    config.support_enabled = False
    await client.say("Should not be accepted", message_id=788)
    assert "Сообщение не принято" in client.text()
    assert not await _messages(sessionmaker)
    await client.press("✅ Готово")
    await client.press("✍️ Задать вопрос")
    assert any("временно недоступна" in alert for alert in client.alerts())


async def test_support_uses_customer_chosen_language(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    async with sessionmaker() as session:
        uow = Uow(session)
        user = await uow.users.get(USER_ID)
        user.lang = "de"
        await uow.commit()
    await client.press_data(SysCb(name="support").pack())
    assert "Stelle hier eine Frage" in client.text()
    await client.press("✍️ Frage stellen")
    await client.say("Meine Frage", message_id=900)
    assert "Nachricht gespeichert" in client.text()
    await client.press("✅ Fertig")
    assert "Wartet auf Support-Antwort" in client.text()


async def _partly_sent_album(maker):
    from shop_bot.db.models.support import SupportAttachment, SupportMessage, SupportOutbox

    async with maker() as session:
        uow = Uow(session)
        thread = await uow.support.thread_for_user(USER_ID, create=True)
        row = SupportMessage(
            thread_id=thread.id,
            direction="out",
            author_id=42,
            kind="album",
            text="First delivered caption",
            visible=True,
        )
        uow.add(row)
        await uow.flush()
        attachments = [
            SupportAttachment(
                message_id=row.id,
                position=n,
                source_message_id=901 + n,
                kind="photo",
                file_id=f"album-{n}",
            )
            for n in range(2)
        ]
        for attachment in attachments:
            uow.add(attachment)
        jobs = [
            SupportOutbox(
                thread_id=thread.id,
                message_id=row.id,
                kind="reply",
                recipient_id=USER_ID,
                actor_id=42,
                operation_key=f"latealbum-{n}",
                payload={"type": "photo", "file_id": f"album-{n}", "_source_ids": [901 + n]},
                state="sent" if n == 0 else "pending",
            )
            for n in range(2)
        ]
        for job in jobs:
            uow.add(job)
        await uow.commit()
        return row.id, attachments[1].id, jobs[1].id


async def test_late_outgoing_album_file_is_private_until_its_delivery_is_confirmed(
    client: Chatter,
    sessionmaker,
) -> None:
    await client.say("/start")
    row_id, late_attachment_id, job_id = await _partly_sent_album(sessionmaker)
    await client.press_data(SysCb(name="support_entry", arg=row_id).pack())
    assert "Открыть вложение #1" in client.buttons()
    assert "Открыть вложение #2" not in client.buttons()
    before = len([call for call in client.session.calls if type(call).__name__ == "SendPhoto"])
    await client.press_data(SysCb(name="support_file", arg=late_attachment_id).pack())
    assert "Вложение недоступно." in client.alerts()
    assert (
        len([call for call in client.session.calls if type(call).__name__ == "SendPhoto"]) == before
    )
    async with sessionmaker() as session:
        uow = Uow(session)
        job = await uow.support.get_outbox(job_id)
        job.state = "sent"
        await uow.commit()
    await client.press_data(SysCb(name="support_entry", arg=row_id).pack())
    assert "Открыть вложение #2" in client.buttons()
    await client.press("Открыть вложение #2")
    photos = [call for call in client.session.calls if type(call).__name__ == "SendPhoto"]
    assert photos[-1].photo == "album-1"

"""Audit operator album handling through actual dispatcher/FSM transitions."""

from datetime import UTC, datetime, timedelta

from aiogram.types import Chat, Message, MessageEntity, PhotoSize

from shop_bot.handlers.admin.common import adm
from shop_bot.handlers.admin.support_panels import support_cb
from shop_bot.repos.uow import Uow
from shop_bot.services import support_drafts
from shop_bot.services.entities import utf16_len
from tests.handlers.test_support_admin import draft_id, question, thread_id


async def album_element(admin, number):
    await admin._feed(
        message=Message(
            message_id=number,
            date=datetime.now(UTC),
            chat=Chat(id=admin.user_id, type="private"),
            from_user=admin._user(),
            media_group_id="operator-late",
            photo=[
                PhotoSize(
                    file_id=f"operator-{number}", file_unique_id=str(number), width=1, height=1
                )
            ],
        )
    )


async def test_late_operator_album_element_after_send_remains_in_same_answer(
    admin, client, sessionmaker, monkeypatch
):
    clock = [datetime.now(UTC).replace(tzinfo=None)]
    monkeypatch.setattr(support_drafts, "utcnow", lambda: clock[0])
    await question(client)
    tid = await thread_id(sessionmaker)
    await admin.say("/admin")
    await admin.press_data(support_cb("reply", tid))
    await album_element(admin, 910)
    did = await draft_id(sessionmaker)
    clock[0] += timedelta(seconds=2)
    await admin.press_data(support_cb("send", did))
    before = len(admin.session.calls)
    clock[0] += timedelta(seconds=6)
    await album_element(admin, 911)
    assert not any(
        type(call).__name__ == "DeleteMessage" and call.message_id == 911
        for call in admin.session.calls[before:]
    )
    async with sessionmaker() as session:
        uow = Uow(session)
        draft = await uow.support.get_draft(did)
        assert {item["source_message_id"] for item in draft.content["items"]} == {910, 911}
        original_id = draft.message_id
        assert len(await uow.support.attachments(original_id)) == 1
    await admin.press_data(support_cb("send", did))
    async with sessionmaker() as session:
        uow = Uow(session)
        outgoing = [row for row in await uow.support.history(tid) if row.direction == "out"]
        assert [row.id for row in outgoing] == [original_id]
        assert len(await uow.support.attachments(original_id)) == 2


async def test_late_album_saved_without_replacing_another_active_input(
    admin, client, sessionmaker, monkeypatch
):
    clock = [datetime.now(UTC).replace(tzinfo=None)]
    monkeypatch.setattr(support_drafts, "utcnow", lambda: clock[0])
    await question(client)
    tid = await thread_id(sessionmaker)
    await admin.say("/admin")
    await admin.press_data(support_cb("reply", tid))
    await album_element(admin, 920)
    did = await draft_id(sessionmaker)
    clock[0] += timedelta(seconds=2)
    await admin.press_data(support_cb("send", did))
    await admin.press_data(adm("users", "find"))
    state = admin.dp.fsm.get_context(bot=admin.bot, chat_id=admin.user_id, user_id=admin.user_id)
    before = await state.get_data()
    clock[0] += timedelta(seconds=6)
    await album_element(admin, 921)
    assert await state.get_data() == before
    assert "Дополнение к альбому сохранено" in admin.text()
    await admin.press("Открыть предпросмотр")
    await admin.press_data(support_cb("send", did))
    async with sessionmaker() as session:
        uow = Uow(session)
        draft = await uow.support.get_draft(did)
        assert len(await uow.support.attachments(draft.message_id)) == 2


async def test_emoji_history_fits_telegram_text_limit_without_losing_originals(
    admin, client, sessionmaker
):
    text = "😀" * 180
    await question(client, text)
    for number in range(81, 90):
        await client.say(text, message_id=number)
    tid = await thread_id(sessionmaker)
    async with sessionmaker() as session:
        user = await Uow(session).users.get(client.user_id)
        user.first_name = "😀" * 64
        await session.commit()
    await admin.say("/admin")
    await admin.press_data(support_cb("card", tid))
    assert utf16_len(admin.text()) <= 4096
    async with sessionmaker() as session:
        rows = await Uow(session).support.history(tid)
        assert len(rows) == 10 and all(row.text == text for row in rows)


async def test_full_admin_message_keeps_all_4096_characters_and_entities(
    admin, client, sessionmaker
):
    await question(client)
    text = "a" * 4096
    await client.say(
        text, message_id=999, entities=[MessageEntity(type="bold", offset=0, length=4096)]
    )
    tid = await thread_id(sessionmaker)
    async with sessionmaker() as session:
        entry = (await Uow(session).support.history(tid, limit=1))[0]
    await admin.say("/admin")
    await admin.press_data(support_cb("message", entry.id))
    assert admin.text() == text
    shown = next(
        call for call in reversed(admin.session.calls) if getattr(call, "text", None) == text
    )
    assert shown.entities[0].length == 4096

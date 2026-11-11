"""Private support data must never be rendered into a group message."""

from datetime import datetime

import pytest
from aiogram.types import CallbackQuery, Chat, Message

from shop_bot.handlers.user.support import SupportState
from shop_bot.keyboards.callbacks import NavCb, SysCb
from shop_bot.repos.uow import Uow

GROUP_ID = -1001234567890


async def _history(client, maker):
    await client.say("/start")
    await client.tap("💬 Поддержка")
    await client.press("✍️ Задать вопрос")
    await client.say("Секретный вопрос клиента", message_id=2000)
    await client.send_photo("private-file")
    async with maker() as session:
        uow = Uow(session)
        thread = await uow.support.thread_for_user(client.user_id)
        rows = await uow.support.history(thread.id)
        photo = next(row for row in rows if row.kind == "photo")
        attachment = (await uow.support.attachments(photo.id))[0]
        return thread.id, rows[-1].id, attachment.id


@pytest.mark.parametrize(
    "action",
    ["nav", "support_write", "support_history", "support_entry", "support_text", "support_file"],
)
async def test_support_callback_in_group_does_not_edit_or_send_private_history(
    client, sessionmaker, action
):
    _, entry_id, attachment_id = await _history(client, sessionmaker)
    arg = attachment_id if action == "support_file" else entry_id
    callback = (
        NavCb(key="support").pack() if action == "nav" else SysCb(name=action, arg=arg).pack()
    )
    group_message = Message(
        message_id=7000,
        date=datetime.now(),
        chat=Chat(id=GROUP_ID, type="supergroup"),
        text="A bot message in the group",
    )
    query = CallbackQuery(
        id="group-support",
        from_user=client._user(),
        chat_instance="group",
        message=group_message,
        data=callback,
    )
    before = len(client.session.calls)
    await client._feed(callback_query=query)
    calls = client.session.calls[before:]
    assert [type(call).__name__ for call in calls] == ["AnswerCallbackQuery"]
    assert calls[0].show_alert
    assert "личном чате" in calls[0].text


async def test_legacy_group_support_state_does_not_accept_group_message(client, sessionmaker):
    thread_id, _, _ = await _history(client, sessionmaker)
    state = client.dp.fsm.get_context(bot=client.bot, chat_id=GROUP_ID, user_id=client.user_id)
    await state.set_state(SupportState.message)
    message = Message(
        message_id=7001,
        date=datetime.now(),
        chat=Chat(id=GROUP_ID, type="supergroup"),
        from_user=client._user(),
        text="This group text must not enter support",
    )
    before = len(client.session.calls)
    await client._feed(message=message)
    async with sessionmaker() as session:
        assert len(await Uow(session).support.history(thread_id)) == 2
    calls = client.session.calls[before:]
    assert not any(type(call).__name__ == "DeleteMessage" for call in calls)
    assert any("личном чате" in (getattr(call, "text", "") or "") for call in calls)

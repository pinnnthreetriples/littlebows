"""Security and navigation across the support/client/admin boundaries."""

from datetime import datetime

from aiogram import Bot
from aiogram.types import Chat, Message, PhotoSize, User

from shop_bot.db.fsm_storage import DbStorage
from shop_bot.db.models.support import SupportTelegramRef
from shop_bot.handlers.user.promo import PromoState
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.main import build_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services.support import receive
from shop_bot.services.support_dispatch import dispatch_once
from tests.handlers.harness import USER_ID, Chatter


def _question(bot: Bot, number: int, *, album: str | None = None) -> Message:
    values = {"text": "Only this customer's private question"}
    if album is not None:
        values = {
            "media_group_id": album,
            "photo": [
                PhotoSize(file_id=f"p{number}", file_unique_id=f"p{number}", width=1, height=1)
            ],
        }
    return Message(
        message_id=number,
        date=datetime.now(),
        chat=Chat(id=USER_ID, type="private"),
        from_user=User(id=USER_ID, is_bot=False, first_name="Customer", language_code="ru"),
        **values,
    ).as_(bot)


async def _thread(maker, config, bot: Bot, *, album: str | None = None):
    async with maker() as session:
        uow = Uow(session)
        entry = await receive(uow, config, _question(bot, 71, album=album), USER_ID)
        await uow.commit()
        return entry.thread_id, entry.id


async def test_admin_deep_link_opens_private_thread_without_language_prompt(
    admin: Chatter,
    config,
    sessionmaker,
    bot,
):
    thread_id, _ = await _thread(sessionmaker, config, bot)
    admin.auto_lang = None
    await admin.say(f"/start support_{thread_id}", message_id=80)
    assert f"#{thread_id}" in admin.text()
    assert "Only this customer's private question" in admin.text()
    assert "✍️ Ответить" in admin.buttons()
    async with sessionmaker() as session:
        record = await Uow(session).users.get(admin.user_id)
        assert record is not None and record.source is None


async def test_customer_cannot_open_admin_thread_using_deep_link(
    client: Chatter,
    config,
    sessionmaker,
    bot,
):
    thread_id, _ = await _thread(sessionmaker, config, bot)
    before = len(client.session.calls)
    await client.say(f"/start support_{thread_id}", message_id=81)
    sent = [getattr(call, "text", "") or "" for call in client.session.calls[before:]]
    assert any("Доступ закрыт" in value for value in sent)
    assert not any("Only this customer's private question" in value for value in sent)


async def test_invalid_support_deep_link_is_not_registered_as_acquisition_source(
    admin: Chatter,
    sessionmaker,
):
    await admin.say("/start support_9999999999999999999999999999999999", message_id=82)
    async with sessionmaker() as session:
        record = await Uow(session).users.get(admin.user_id)
        assert record is None or record.source is None


async def test_late_album_content_reopens_answered_dialog(config, sessionmaker, bot):
    thread_id, message_id = await _thread(sessionmaker, config, bot, album="album-1")
    async with sessionmaker() as session:
        uow = Uow(session)
        thread = await uow.support.get_thread(thread_id)
        assert thread is not None
        thread.answered_message_id = message_id
        thread.waiting_since = None
        await uow.commit()
    async with sessionmaker() as session:
        uow = Uow(session)
        await receive(uow, config, _question(bot, 72, album="album-1"), USER_ID)
        await uow.commit()
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.support.count_waiting() == 1
        messages = await uow.support.history(thread_id)
        attachments = [
            part for entry in messages for part in await uow.support.attachments(entry.id)
        ]
        assert {part.file_id for part in attachments} == {"p71", "p72"}


async def test_received_customer_activity_clears_stopped_bot_flag(config, sessionmaker, bot):
    await _thread(sessionmaker, config, bot)
    async with sessionmaker() as session:
        uow = Uow(session)
        user = await uow.users.get(USER_ID)
        assert user is not None
        user.blocked = True
        await uow.commit()
    async with sessionmaker() as session:
        uow = Uow(session)
        await receive(uow, config, _question(bot, 73), USER_ID)
        await uow.commit()
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None and not user.blocked


async def test_forged_client_history_and_attachment_callbacks_reveal_nothing(
    dp,
    config,
    sessionmaker,
    bot,
):
    thread_id, message_id = await _thread(sessionmaker, config, bot, album="private-photo")
    async with sessionmaker() as session:
        attachments = await Uow(session).support.attachments(message_id)
        attachment_id = attachments[0].id
    stranger = Chatter(dp, bot, bot.session, USER_ID + 1)
    await stranger.say("/start", message_id=90)
    for name, target in (("support_entry", message_id), ("support_file", attachment_id)):
        before = len(stranger.session.calls)
        await stranger.press_data(SysCb(name=name, arg=target).pack())
        calls = stranger.session.calls[before:]
        assert not any(type(call).__name__ == "SendPhoto" for call in calls)
        assert any(type(call).__name__ == "AnswerCallbackQuery" for call in calls)
        assert not any("p71" in str(getattr(call, "photo", "")) for call in calls)
    async with sessionmaker() as session:
        assert await Uow(session).support.get_thread(thread_id) is not None


async def test_reply_to_support_does_not_consume_another_active_input(
    client: Chatter,
    config,
    sessionmaker,
    bot,
):
    thread_id, message_id = await _thread(sessionmaker, config, bot)
    async with sessionmaker() as session:
        session.add(
            SupportTelegramRef(
                bot_id=bot.id,
                chat_id=USER_ID,
                telegram_message_id=500,
                thread_id=thread_id,
                message_id=message_id,
                kind="reply",
            )
        )
        await session.commit()
    state = client.dp.fsm.get_context(bot=bot, chat_id=USER_ID, user_id=USER_ID)
    await state.set_state(PromoState.code)
    reply = _question(bot, 91).model_copy(
        update={
            "reply_to_message": Message(
                message_id=500,
                date=datetime.now(),
                chat=Chat(id=USER_ID, type="private"),
                text="Support response",
            ),
        }
    )
    before = len(client.session.calls)
    await client._feed(message=reply)
    assert await state.get_state() == PromoState.code.state
    assert "Перейти в поддержку" in client.buttons()
    assert not any(
        type(call).__name__ == "DeleteMessage" and call.message_id == 91
        for call in client.session.calls[before:]
    )
    async with sessionmaker() as session:
        assert len(await Uow(session).support.history(thread_id)) == 1


async def _ask_in_chat(chat: Chatter, text: str, number: int) -> None:
    await chat.say("/start", message_id=number)
    await chat.tap("💬 Поддержка")
    await chat.press("✍️ Задать вопрос")
    await chat.say(text, message_id=number + 1)


async def _press_preview(chat: Chatter) -> None:
    # The content preview is sent below its controls, so Chatter.last is the content.
    for call in reversed(chat.session.calls):
        if getattr(call, "chat_id", None) != chat.user_id:
            continue
        markup = getattr(call, "reply_markup", None)
        for row in getattr(markup, "inline_keyboard", []):
            for button in row:
                if button.text == "✅ Отправить":
                    await chat.press_data(button.callback_data)
                    return
    raise AssertionError("No send control was shown with the preview")


async def test_two_customers_and_two_admins_takeover_and_reply_without_cross_delivery(
    client: Chatter,
    admin: Chatter,
    dp,
    config,
    sessionmaker,
    bot,
):
    config.admin_ids = (*config.admin_ids, 43)
    second_client = Chatter(dp, bot, bot.session, USER_ID + 1)
    second_admin = Chatter(dp, bot, bot.session, 43)
    await _ask_in_chat(client, "First customer's question", 110)
    await _ask_in_chat(second_client, "Second customer's question", 120)
    async with sessionmaker() as session:
        thread = await Uow(session).support.thread_for_user(USER_ID)
        assert thread is not None
        thread_id = thread.id
    await admin.say(f"/start support_{thread_id}", message_id=130)
    await admin.press("✍️ Ответить")
    await second_admin.say(f"/start support_{thread_id}", message_id=140)
    await second_admin.press("Забрать диалог")
    await second_admin.press("Забрать")
    await admin.say("Stale administrator must not deliver this", message_id=131)
    await second_admin.say("Answer for the first customer only", message_id=141)
    await _press_preview(second_admin)
    for _ in range(12):
        if not await dispatch_once(bot, sessionmaker, config):
            break
    actual_answers = [
        call
        for call in bot.session.calls
        if type(call).__name__ == "SendMessage"
        and getattr(call, "text", "") == "Answer for the first customer only"
        and call.chat_id in {USER_ID, USER_ID + 1}
    ]
    assert [call.chat_id for call in actual_answers] == [USER_ID]
    assert not any(
        type(call).__name__ == "SendMessage"
        and call.chat_id == USER_ID
        and getattr(call, "text", "") == "Stale administrator must not deliver this"
        for call in bot.session.calls
    )
    async with sessionmaker() as session:
        waiting = await Uow(session).support.list_threads()
        assert [thread.user_id for thread in waiting] == [USER_ID + 1]


async def test_unfinished_support_input_and_history_survive_dispatcher_recreation(
    filedb,
    config,
    bot,
    tmp_path,
):
    fsm_url = f"sqlite+aiosqlite:///{tmp_path / 'restart-fsm.db'}"
    first_storage = DbStorage(fsm_url)
    try:
        first = Chatter(
            build_dispatcher(config, filedb, storage=first_storage), bot, bot.session, USER_ID
        )
        await _ask_in_chat(first, "Question before restart", 200)
    finally:
        await first_storage.close()
    restored_storage = DbStorage(fsm_url)
    try:
        restored = Chatter(
            build_dispatcher(config, filedb, storage=restored_storage),
            bot,
            bot.session,
            USER_ID,
        )
        # No /start or re-entry: the persisted input step must accept the continuation.
        await restored.say("Continuation after restart", message_id=202)
        async with filedb() as session:
            uow = Uow(session)
            thread = await uow.support.thread_for_user(USER_ID)
            assert thread is not None
            messages = await uow.support.history(thread.id)
            assert [row.text for row in reversed(messages)] == [
                "Question before restart",
                "Continuation after restart",
            ]
            assert await uow.support.count_waiting() == 1
    finally:
        await restored_storage.close()

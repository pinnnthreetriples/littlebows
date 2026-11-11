"""Permanent support messages survive the ordinary replaceable-screen lifecycle."""

import asyncio
from datetime import datetime

from aiogram import Bot
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.types import CallbackQuery, Chat, Message, User

from shop_bot.config import Settings
from shop_bot.db.models.support import SupportTelegramRef
from shop_bot.handlers.ui import put_screen, reply_hint, show
from shop_bot.middlewares.context import ContextMiddleware
from shop_bot.repos.uow import Uow
from shop_bot.services.live_screen import PINNED_MAX, SLOTS, drop
from shop_bot.services.render import Rendered
from tests.handlers.harness import TEST_TOKEN, USER_ID, RecordingSession


async def _persist_ref(maker, message_id: int, kind: str = "reply") -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.users.touch(USER_ID, "client", "Client", None)
        thread = await uow.support.thread_for_user(USER_ID, create=True)
        assert thread is not None
        session.add(
            SupportTelegramRef(
                bot_id=1,
                chat_id=USER_ID,
                telegram_message_id=message_id,
                thread_id=thread.id,
                kind=kind,
            )
        )
        await uow.commit()


def _permanent_message(bot: Bot, message_id: int) -> Message:
    return Message(
        message_id=message_id,
        date=datetime.now(),
        chat=Chat(id=USER_ID, type="private"),
        text="Saved support reply",
    ).as_(bot)


async def test_old_support_reply_stays_protected_after_pin_eviction_and_restart(sessionmaker):
    await _persist_ref(sessionmaker, 500)
    SLOTS.bind(MemoryStorage(), 1, sessionmaker)
    await SLOTS.pin(USER_ID, 500)
    for number in range(PINNED_MAX + 1):
        await SLOTS.pin(USER_ID, 1000 + number)
    assert await SLOTS.pinned(USER_ID, 500)
    # Restarted/cleared FSM has no short-term pins, but the main DB retains the reference.
    SLOTS.bind(MemoryStorage(), 1, sessionmaker)
    assert await SLOTS.pinned(USER_ID, 500)
    assert not await SLOTS.pinned(USER_ID + 1, 500)


async def test_screen_cleanup_deletes_temporary_messages_only(sessionmaker):
    await _persist_ref(sessionmaker, 500)
    SLOTS.bind(MemoryStorage(), 1, sessionmaker)
    transport = RecordingSession()
    async with Bot("1:test", session=transport) as bot:
        await drop(bot, USER_ID, [500, 501])
    deleted = [
        call.message_id for call in transport.calls if type(call).__name__ == "DeleteMessage"
    ]
    assert deleted == [501]


async def test_click_on_saved_reply_opens_new_screen_without_overwriting_it(sessionmaker):
    await _persist_ref(sessionmaker, 500)
    SLOTS.bind(MemoryStorage(), 1, sessionmaker)
    transport = RecordingSession()
    async with Bot("1:test", session=transport) as bot:
        query = CallbackQuery(
            id="old",
            from_user=User(id=USER_ID, first_name="Client", is_bot=False),
            chat_instance="chat",
            message=_permanent_message(bot, 500),
            data="n:support",
        ).as_(bot)
        await show(query, Rendered(text="History"), bot)
    assert any(type(call).__name__ == "SendMessage" for call in transport.calls)
    assert not any(
        getattr(call, "message_id", None) == 500
        and type(call).__name__ in {"EditMessageText", "DeleteMessage"}
        for call in transport.calls
    )


async def test_noncallback_navigation_cannot_edit_saved_support_reply(sessionmaker):
    await _persist_ref(sessionmaker, 500)
    SLOTS.bind(MemoryStorage(), 1, sessionmaker)
    await SLOTS.keep(USER_ID, [500])
    transport = RecordingSession()
    async with Bot("1:test", session=transport) as bot:
        await put_screen(bot, USER_ID, Rendered(text="Main menu"))
    assert not any(
        getattr(call, "message_id", None) == 500
        and type(call).__name__ in {"EditMessageText", "DeleteMessage"}
        for call in transport.calls
    )


async def test_input_hint_does_not_delete_persisted_incoming_support_message(sessionmaker):
    await _persist_ref(sessionmaker, 500, kind="incoming")
    SLOTS.bind(MemoryStorage(), 1, sessionmaker)
    transport = RecordingSession()
    async with Bot("1:test", session=transport) as bot:
        await reply_hint(_permanent_message(bot, 500), "Please use support buttons")
    assert not any(type(call).__name__ == "DeleteMessage" for call in transport.calls)


async def test_detached_task_does_not_reuse_the_request_unit_of_work(sessionmaker):
    await _persist_ref(sessionmaker, 500)
    SLOTS.bind(MemoryStorage(), 1, sessionmaker)
    resume = asyncio.Event()
    tasks = []

    async def look_up_after_request_ends():
        await resume.wait()
        return await SLOTS.pinned(USER_ID, 500)

    async def invalid_request_lookup(*_args):
        raise AssertionError("Detached background task reused the request session")

    async def handler(_event, data):
        data["uow"].support.telegram_ref = invalid_request_lookup
        tasks.append(asyncio.create_task(look_up_after_request_ends()))

    config = Settings(bot_token=TEST_TOKEN, admin_ids=(42,))
    middleware = ContextMiddleware(sessionmaker, config)
    transport = RecordingSession()
    async with Bot("1:test", session=transport) as bot:
        try:
            await middleware(handler, _permanent_message(bot, 900), {})
        finally:
            resume.set()
            results = await asyncio.gather(*tasks)
    assert results == [True]

from aiogram import Bot

from shop_bot.handlers.ui import put_screen
from shop_bot.services.live_screen import PINNED_MAX, SLOTS, drop, hint, notify
from shop_bot.services.render import Rendered
from tests.handlers.harness import USER_ID, RecordingSession


def _bot() -> tuple[Bot, RecordingSession]:
    session = RecordingSession()
    return Bot("1:test", session=session), session


def _deleted(session: RecordingSession) -> list[int]:
    return [c.message_id for c in session.calls if type(c).__name__ == "DeleteMessage"]  # type: ignore[attr-defined]


async def test_next_screen_edits_the_current_one_and_removes_its_hints() -> None:
    bot, session = _bot()
    await put_screen(bot, USER_ID, Rendered(text="first"))
    screen = (await SLOTS.ids(USER_ID))[0]
    await hint(bot, USER_ID, "wrong input")
    note = (await SLOTS.ids(USER_ID))[1]
    await put_screen(bot, USER_ID, Rendered(text="second"))
    assert type(session.calls[-2]).__name__ == "EditMessageText"
    assert await SLOTS.ids(USER_ID) == [screen]
    assert _deleted(session) == [note]


async def test_notification_takes_the_screen_place_with_a_menu_button() -> None:
    bot, session = _bot()
    await put_screen(bot, USER_ID, Rendered(text="menu"))
    screen = (await SLOTS.ids(USER_ID))[0]
    assert await notify(bot, USER_ID, "copy finished")
    sent = session.calls[-2]
    assert type(sent).__name__ == "SendMessage"
    assert sent.reply_markup.inline_keyboard[-1][0].text == "🏠 В меню"  # type: ignore[attr-defined]
    assert _deleted(session) == [screen]
    assert await SLOTS.ids(USER_ID) != [screen]


async def test_cleanup_leaves_pinned_messages_in_the_chat() -> None:
    bot, session = _bot()
    await SLOTS.pin(USER_ID, 500)
    await drop(bot, USER_ID, [500, 501])
    assert _deleted(session) == [501]


async def test_the_oldest_pin_turns_back_into_an_ordinary_message_past_the_limit() -> None:
    await SLOTS.pin(USER_ID, 500)
    for number in range(PINNED_MAX):
        await SLOTS.pin(USER_ID, 1000 + number)
    assert not await SLOTS.pinned(USER_ID, 500)
    assert await SLOTS.pinned(USER_ID, 1000) and await SLOTS.pinned(USER_ID, 999 + PINNED_MAX)
    await SLOTS.pin(USER_ID, 1000, on=False)
    assert not await SLOTS.pinned(USER_ID, 1000)

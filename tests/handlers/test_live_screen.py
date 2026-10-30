from aiogram import Bot

from shop_bot.handlers.ui import put_screen
from shop_bot.services.html_text import from_html
from shop_bot.services.live_screen import SLOTS, hint, notify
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


def test_html_becomes_entities_with_utf16_offsets() -> None:
    text, entities = from_html(
        '📋 <b>Жирный</b> <code>-100</code> <a href="https://x.io">ссылка</a>'
    )
    assert text == "📋 Жирный -100 ссылка"
    assert [(e.type, e.offset, e.length) for e in entities] == [
        ("bold", 3, 6),
        ("code", 10, 4),
        ("text_link", 15, 6),
    ]
    assert entities[2].url == "https://x.io"

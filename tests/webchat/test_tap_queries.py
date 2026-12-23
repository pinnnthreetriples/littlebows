"""What one tap of the menu costs the databases (the shop's and the web chat's): every statement
is a few milliseconds on the server's one CPU."""

from collections.abc import Iterator
from contextlib import contextmanager
from time import time

import pytest
from sqlalchemy import event
from sqlalchemy.engine import Engine

from shop_bot.services import day_visits, live_screen
from tests.webchat.conftest import WEB_USER, Web
from tests.webchat.test_driver import _button

# It was 29: the step read 7 times and written 4 (fsm_storage.py), each new web message read back
# after its insert and each removed one read before its removal (store.py).
MENU_TAP = 14


@contextmanager
def counted() -> Iterator[list[str]]:
    statements: list[str] = []

    def note(_conn, _cursor, statement, *_args) -> None:
        statements.append(" ".join(statement.split())[:90])

    event.listen(Engine, "before_cursor_execute", note)
    try:
        yield statements
    finally:
        event.remove(Engine, "before_cursor_execute", note)


async def test_a_menu_tap_reads_each_thing_once(web: Web, monkeypatch: pytest.MonkeyPatch) -> None:
    ops = await web.driver.say(web.user(), "/start")
    message_id, data = _button(ops, "🇷🇺 Русский")
    await web.driver.press(web.user(), message_id, data)
    rows = await web.store.keyboard(WEB_USER)
    assert rows
    key = rows[0][0]["text"]
    await web.driver.say(web.user(), key)  # the first visit of the section notes it
    await day_visits.drain()  # the day's first visit is written beside the answers
    later = time() + 2  # people tap seconds apart, and the time alone is nothing to write
    monkeypatch.setattr(live_screen, "time", lambda: later)
    with counted() as statements:
        await web.driver.say(web.user(), key)
    assert len(statements) <= MENU_TAP, "\n".join(statements)

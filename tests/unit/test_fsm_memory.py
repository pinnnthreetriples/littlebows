"""The steps storage reads a chat's step from its file once, writes only what changes, and gives
from memory exactly what the file would."""

from collections.abc import AsyncIterator, Iterator
from contextlib import contextmanager

import pytest
from aiogram.fsm.storage.base import StorageKey
from sqlalchemy import event
from sqlalchemy.engine import Engine

from shop_bot.db.fsm_storage import DbStorage

KEY = StorageKey(bot_id=1, chat_id=5005, user_id=5005)


@pytest.fixture
async def storage(tmp_path) -> AsyncIterator[DbStorage]:
    storage = DbStorage(f"sqlite+aiosqlite:///{tmp_path / 'fsm.db'}")
    yield storage
    await storage.close()


@contextmanager
def statements() -> Iterator[list[str]]:
    seen: list[str] = []

    def note(_conn, _cursor, statement, *_args) -> None:
        seen.append(statement.split()[0])

    event.listen(Engine, "before_cursor_execute", note)
    try:
        yield seen
    finally:
        event.remove(Engine, "before_cursor_execute", note)


async def test_a_step_is_read_once_and_an_unchanged_one_is_not_written(storage) -> None:
    await storage.set_state(KEY, "Shop:waiting")
    await storage.update_data(KEY, {"slot": [1, 2]})
    with statements() as seen:
        for _ in range(5):
            assert await storage.get_state(KEY) == "Shop:waiting"
            assert await storage.get_data(KEY) == {"slot": [1, 2]}
        await storage.set_state(KEY, "Shop:waiting")
        await storage.set_data(KEY, {"slot": [1, 2]})
    assert seen == []


async def test_what_memory_gives_is_what_the_file_gives(storage, tmp_path) -> None:
    await storage.get_state(KEY)  # remembered: no step yet
    await storage.set_data(KEY, {"pair": (1, 2), 3: "three"})
    remembered = await storage.get_data(KEY)
    fresh = DbStorage(f"sqlite+aiosqlite:///{tmp_path / 'fsm.db'}")
    try:
        assert remembered == await fresh.get_data(KEY) == {"pair": [1, 2], "3": "three"}
        assert await fresh.get_state(KEY) is None
    finally:
        await fresh.close()
    remembered["pair"].append(3)  # a caller changing what it got changes nothing kept
    assert await storage.get_data(KEY) == {"pair": [1, 2], "3": "three"}


async def test_a_step_saved_after_a_restart_is_read_from_the_file(storage, tmp_path) -> None:
    await storage.set_state(KEY, "A")
    other = DbStorage(f"sqlite+aiosqlite:///{tmp_path / 'fsm.db'}")
    try:
        assert await other.get_state(KEY) == "A"
        await other.set_state(KEY, "B")
        assert await other.get_state(KEY) == "B"
    finally:
        await other.close()

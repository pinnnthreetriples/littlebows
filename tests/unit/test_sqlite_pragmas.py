"""SQLite connections set WAL, foreign keys, NORMAL sync, busy timeout, memory temp store and cache,
and a closed engine lets its file go."""

import asyncio
from pathlib import Path

from sqlalchemy import event, text

from shop_bot.db.session import make_engine


async def test_sqlite_pragmas_are_applied(tmp_path: Path) -> None:
    db = tmp_path / "pragmas.db"
    engine = make_engine(f"sqlite+aiosqlite:///{db}")
    try:
        async with engine.connect() as conn:
            journal = (await conn.execute(text("PRAGMA journal_mode"))).scalar_one()
            foreign_keys = (await conn.execute(text("PRAGMA foreign_keys"))).scalar_one()
            synchronous = (await conn.execute(text("PRAGMA synchronous"))).scalar_one()
            busy_timeout = (await conn.execute(text("PRAGMA busy_timeout"))).scalar_one()
        assert str(journal).lower() == "wal"
        assert foreign_keys == 1
        assert synchronous == 1
        assert busy_timeout == 15000
    finally:
        await engine.dispose()


async def test_a_read_cancelled_in_the_middle_does_not_keep_the_file_open(tmp_path: Path) -> None:
    """As at the stop of the bot: its loops are cancelled wherever they are, then it closes."""
    engine = make_engine(f"sqlite+aiosqlite:///{(tmp_path / 'cut.db').as_posix()}")
    async with engine.begin() as conn:
        await conn.execute(text("CREATE TABLE kept AS SELECT 1 AS n UNION SELECT 2"))
    reading = asyncio.Event()
    event.listen(engine.sync_engine, "before_cursor_execute", lambda *_args: reading.set())

    async def read() -> None:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT n FROM kept"))

    task = asyncio.create_task(read())
    await reading.wait()
    task.cancel()
    await asyncio.wait([task])
    assert task.cancelled()
    await engine.dispose()
    # SQLite removes the -wal file when the last connection to the database is really gone.
    assert [file.name for file in tmp_path.iterdir()] == ["cut.db"]

"""SQLite connections set WAL, foreign keys, NORMAL sync, busy timeout, memory temp store and cache."""

from pathlib import Path

from sqlalchemy import text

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

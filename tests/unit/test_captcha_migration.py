import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from tests.unit.test_migrations import _migrate


async def test_existing_users_keep_access_and_future_users_need_captcha(tmp_path: Path) -> None:
    db = tmp_path / "captcha.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, "a3e6c9d1f457")
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO users (id, first_name, game_tries, blocked) VALUES (71, 'Тест', 5, 0)"
        )
    await asyncio.to_thread(_migrate, url, "b4f8d2a6c901")
    with closing(sqlite3.connect(db)) as conn, conn:
        assert conn.execute(
            "SELECT captcha_verified, game_tries FROM users WHERE id=71"
        ).fetchone() == (1, 5)
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (72, 'Новый', 0)")
        assert conn.execute("SELECT captcha_verified FROM users WHERE id=72").fetchone() == (0,)
        assert conn.execute(
            "SELECT count(*) FROM screens WHERE key IN ('captcha','captcha_locked')"
        ).fetchone() == (2,)
    await asyncio.to_thread(_migrate, url, "b4f8d2a6c901")
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT captcha_verified FROM users WHERE id=72").fetchone() == (0,)

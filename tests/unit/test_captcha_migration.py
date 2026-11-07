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


def _downgrade(url: str) -> None:
    from alembic import command
    from alembic.config import Config

    from shop_bot.db.migrate import ALEMBIC_INI

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    command.downgrade(config, "a3e6c9d1f457")


def _edited_screens(db: Path) -> tuple[int, int]:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute(
            "INSERT INTO users (id, first_name, game_tries, blocked) VALUES (71, 'Тест', 5, 0)"
        )
        conn.execute(
            "INSERT INTO screens (key, title, text, entities) VALUES ('unrelated', 'Другой', '', '[]')"
        )
        ids = dict(conn.execute("SELECT key, id FROM screens"))
        for key in ("captcha", "captcha_locked", "unrelated"):
            conn.execute(
                "INSERT INTO buttons (screen_id, row, pos, text, action, visible) "
                "VALUES (?, 0, 0, 'Support', 'sys:support', 1)",
                (ids[key],),
            )
            conn.execute(
                "INSERT INTO screen_versions (screen_id, lang, text, entities) "
                "VALUES (?, 'ru', 'Старый текст', '[]')",
                (ids[key],),
            )
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        return ids["captcha"], ids["unrelated"]


async def test_downgrade_cleans_children_and_preserves_unrelated_data(tmp_path: Path) -> None:
    db = tmp_path / "downgrade.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, "b4f8d2a6c901")
    removed_id, keep_id = _edited_screens(db)
    await asyncio.to_thread(_downgrade, url)
    with closing(sqlite3.connect(db)) as conn, conn:
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        for query in ("SELECT screen_id FROM buttons", "SELECT screen_id FROM screen_versions"):
            assert conn.execute(query).fetchall() == [(keep_id,)]
        assert conn.execute("SELECT game_tries FROM users WHERE id=71").fetchone() == (5,)
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) "
            "VALUES (?, 'reused', 'Новый', '', '[]')",
            (removed_id,),
        )
        assert (
            conn.execute("SELECT text FROM buttons WHERE screen_id=?", (removed_id,)).fetchall()
            == []
        )
        assert (
            conn.execute(
                "SELECT text FROM screen_versions WHERE screen_id=?", (removed_id,)
            ).fetchall()
            == []
        )
    await asyncio.to_thread(_migrate, url, "b4f8d2a6c901")
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        assert conn.execute(
            "SELECT count(*) FROM screens WHERE key IN ('captcha', 'captcha_locked')"
        ).fetchone() == (2,)

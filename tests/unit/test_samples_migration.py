"""v3samples: the table and the «🎞 Пробники» button above «Назад» of the two video screens."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, REVISION = "v2newbiepings", "v3samples"


def _config(url: str) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    return config


def _rows(db: Path, key: str) -> list[tuple[int, str, str]]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(
            "SELECT b.row, b.action, b.text FROM buttons b JOIN screens s ON s.id = b.screen_id "
            "WHERE s.key = ? ORDER BY b.row, b.pos",
            (key,),
        ).fetchall()


def _tables(db: Path) -> set[str]:
    with closing(sqlite3.connect(db)) as conn:
        return {n for (n,) in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def _old_screens(db: Path) -> None:
    """The two screens as an owner may have them: a text of their own, an extra button."""
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM buttons")
        conn.execute("DELETE FROM screens")
        for sid, key in ((1, "videos"), (2, "videos_regular")):
            conn.execute(
                "INSERT INTO screens (id, key, title, text, entities) VALUES (?, ?, '', 'мой', '[]')",
                (sid, key),
            )
        buttons = [
            (1, 0, "sys:videos_regular", "Обычное"),
            (1, 1, "sys:videos_premium", "Премиум"),
            (1, 2, "screen:main", "Назад"),
            (2, 0, "slot:video_options", "Количество"),
            (2, 1, "sys:video_custom", "Своё"),
            (2, 2, "sys:videos", "Назад"),
            (2, 3, "url:https://t.me/help", "Помощь"),
        ]
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) "
            "VALUES (?, ?, 0, ?, ?, 1)",
            [(s, r, text, action) for s, r, action, text in buttons],
        )


async def test_the_button_lands_above_back_and_comes_off_again(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    config = _config(f"sqlite+aiosqlite:///{db}")
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    _old_screens(db)
    before = {key: _rows(db, key) for key in ("videos", "videos_regular")}
    await asyncio.to_thread(command.upgrade, config, REVISION)
    assert "samples" in _tables(db)
    assert [a for _, a, _ in _rows(db, "videos")] == [
        "sys:videos_regular",
        "sys:videos_premium",
        "sys:samples",
        "screen:main",
    ]
    regular = _rows(db, "videos_regular")
    assert regular[2] == (2, "sys:samples", "🎞 Пробники")
    assert regular[3:] == [(3, "sys:videos", "Назад"), (4, "url:https://t.me/help", "Помощь")]
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT DISTINCT text FROM screens").fetchall() == [("мой",)]
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert {key: _rows(db, key) for key in before} == before
    assert "samples" not in _tables(db)
    await asyncio.to_thread(command.upgrade, config, REVISION)
    await asyncio.to_thread(command.upgrade, config, "head")
    assert [a for _, a, _ in _rows(db, "videos")].count("sys:samples") == 1


async def test_a_screen_without_back_gets_the_button_at_the_end(tmp_path: Path) -> None:
    db = tmp_path / "noback.db"
    config = _config(f"sqlite+aiosqlite:///{db}")
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    _old_screens(db)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM buttons WHERE action = 'screen:main'")
    await asyncio.to_thread(command.upgrade, config, REVISION)
    assert _rows(db, "videos")[-1] == (2, "sys:samples", "🎞 Пробники")


async def test_an_empty_database_gets_the_table_and_no_button(tmp_path: Path) -> None:
    db = tmp_path / "empty.db"
    await asyncio.to_thread(command.upgrade, _config(f"sqlite+aiosqlite:///{db}"), REVISION)
    assert "samples" in _tables(db)
    assert _rows(db, "videos") == [] and _rows(db, "videos_regular") == []  # the seed makes them

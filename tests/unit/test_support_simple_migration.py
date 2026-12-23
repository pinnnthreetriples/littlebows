"""t4supportsimple: «Поддержка» is a link to the manager; the conversation screens are gone."""

import sqlite3
from contextlib import closing
from pathlib import Path

from shop_bot.db.migrate import upgrade
from tests.unit.test_migrations import _up

CONVERSATION = {
    "support_write",
    "support_sent",
    "support_history",
    "support_entry",
    "support_switch",
    "support_stay",
    "support_error",
}


def _rows(db: sqlite3.Connection, sql: str) -> list[tuple]:
    return db.execute(sql).fetchall()


async def test_support_becomes_a_link_to_the_manager(tmp_path: Path) -> None:
    path = tmp_path / "support.db"
    url = f"sqlite+aiosqlite:///{path}"
    await _up(url, "t3retention")
    with closing(sqlite3.connect(path)) as db, db:
        before = {row[0] for row in _rows(db, "SELECT key FROM screens")}
        assert CONVERSATION <= before
        db.execute(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (900, 'main', '', '', '[]')"
        )
        db.execute(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) "
            "VALUES (900, 0, 0, '💬 Поддержка', 'sys:support', 1)"
        )
    await upgrade(url)
    with closing(sqlite3.connect(path)) as db:
        keys = {row[0] for row in _rows(db, "SELECT key FROM screens")}
        assert "support" in keys and not keys & CONVERSATION
        assert _rows(
            db,
            "SELECT b.text, b.action, b.style FROM buttons b JOIN screens s ON s.id = b.screen_id "
            "WHERE s.key = 'support' ORDER BY b.row, b.pos",
        ) == [
            ("✉️ Написать менеджеру", "url:https://t.me/lbwssupport", "primary"),  # z5blue
            ("⬅️ Назад", "screen:main", "danger"),
        ]
        assert not _rows(db, "SELECT id FROM buttons WHERE action LIKE 'sys:support%'")
        assert _rows(db, "SELECT action FROM buttons WHERE text = '💬 Поддержка'") == [
            ("screen:support",)
        ]


async def test_the_support_tables_stay_until_the_next_change(tmp_path: Path) -> None:
    path = tmp_path / "keep.db"
    url = f"sqlite+aiosqlite:///{path}"
    await _up(url, "t3retention")
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO users (id, first_name, blocked) VALUES (1, 'Client', 0)")
        db.execute("INSERT INTO support_threads (user_id) VALUES (1)")
    await _up(url, "zj1prizetold")  # the next one drops them
    with closing(sqlite3.connect(path)) as db:
        assert _rows(db, "SELECT user_id FROM support_threads") == [(1,)]
        assert "support" in {row[0] for row in _rows(db, "SELECT key FROM screens")}


def _support_rows(db: sqlite3.Connection) -> list[tuple]:
    return _rows(
        db,
        "SELECT b.text, b.action FROM buttons b JOIN screens s ON s.id = b.screen_id "
        "WHERE s.key = 'support' ORDER BY b.row, b.pos",
    )


NEW_BUTTONS = [
    ("✉️ Написать менеджеру", "url:https://t.me/lbwssupport"),
    ("⬅️ Назад", "screen:main"),
]


async def test_the_owners_edits_of_the_support_screen_are_replaced(tmp_path: Path) -> None:
    path = tmp_path / "edited.db"
    url = f"sqlite+aiosqlite:///{path}"
    await _up(url, "t3retention")
    with closing(sqlite3.connect(path)) as db, db:
        (sid,) = _rows(db, "SELECT id FROM screens WHERE key = 'support'")[0]
        db.execute(
            "UPDATE screens SET title = 'Моя поддержка', text = 'Отправь вопрос, фото или видео', "
            'texts = \'{"en": {"text": "Own text", "entities": [], "manual": true}}\' '
            "WHERE id = ?",
            (sid,),
        )
        db.execute(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible, texts) "
            "VALUES (?, 5, 0, 'Моя кнопка', 'screen:games', 1, '{\"en\": \"Mine\"}')",
            (sid,),
        )
        db.execute(
            "INSERT INTO screen_versions (screen_id, text, entities, lang) "
            "VALUES (?, 'Старый текст', '[]', 'ru')",
            (sid,),
        )
    await upgrade(url)
    with closing(sqlite3.connect(path)) as db:
        assert _rows(db, "SELECT id FROM screens WHERE key = 'support'") == [(sid,)]
        screen = db.execute("SELECT title, text, texts FROM screens WHERE id = ?", (sid,))
        assert (
            screen.fetchall()
            == [
                (
                    "Поддержка",
                    "💬 Поддержка\n\nЕсть вопрос или проблема? Напиши нашему менеджеру.",  # y4typograph, run by upgrade
                    "{}",
                )
            ]
        )
        assert _support_rows(db) == NEW_BUTTONS
        versions = db.execute("SELECT id FROM screen_versions WHERE screen_id = ?", (sid,))
        assert not versions.fetchall()


async def test_a_missing_support_screen_is_created(tmp_path: Path) -> None:
    path = tmp_path / "missing.db"
    url = f"sqlite+aiosqlite:///{path}"
    await _up(url, "t3retention")
    with closing(sqlite3.connect(path)) as db, db:
        (sid,) = _rows(db, "SELECT id FROM screens WHERE key = 'support'")[0]
        db.execute("DELETE FROM buttons WHERE screen_id = ?", (sid,))
        db.execute("DELETE FROM screen_versions WHERE screen_id = ?", (sid,))
        db.execute("DELETE FROM screens WHERE id = ?", (sid,))
    await upgrade(url)
    with closing(sqlite3.connect(path)) as db:
        assert _rows(db, "SELECT title FROM screens WHERE key = 'support'") == [("Поддержка",)]
        assert _support_rows(db) == NEW_BUTTONS

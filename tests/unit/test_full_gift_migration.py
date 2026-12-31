"""Only archives with a link can be awarded, in the order used by the owner."""

import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command

from tests.unit.test_heleket_button_migration import _config


@pytest.mark.parametrize("goal, expected", [("0", "3000"), ("4500", "4500"), (None, "3000")])
def test_enable_full_gift(tmp_path: Path, goal: str | None, expected: str) -> None:
    db = tmp_path / "game.db"
    config = _config(f"sqlite+aiosqlite:///{db}")
    command.upgrade(config, "zv1finance")
    with closing(sqlite3.connect(db)) as conn:
        conn.execute("UPDATE full_access_tariffs SET url = 'https://example.com/b' WHERE id = 2")
        conn.execute(
            "UPDATE full_access_tariffs SET url = 'https://example.com/a', position = 1 WHERE id = 3"
        )
        if goal is not None:
            conn.execute("INSERT INTO settings VALUES ('gift_full_stars', ?)", (goal,))
        conn.commit()
    command.upgrade(config, "zw1fullgift")
    with closing(sqlite3.connect(db)) as conn:
        settings = dict(conn.execute("SELECT key, value FROM settings"))
        assert settings["gift_full_tariff"] == "3"
        assert settings["gift_full_stars"] == expected


def test_no_link_no_gift(tmp_path: Path) -> None:
    db = tmp_path / "game.db"
    command.upgrade(_config(f"sqlite+aiosqlite:///{db}"), "zw1fullgift")
    with closing(sqlite3.connect(db)) as conn:
        settings = dict(conn.execute("SELECT key, value FROM settings"))
        assert "gift_full_tariff" not in settings

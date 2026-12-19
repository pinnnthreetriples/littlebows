"""z8peekrecut: every ready piece goes back into the queue to be cut with the weaker blur; the other
rows and the pictures' names stay; the downgrade changes nothing."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, THIS = "z7langtext", "z8peekrecut"
ROWS = "SELECT link_id, state, token, attempts, next_at, error FROM video_peeks ORDER BY link_id"


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


def _run(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute(sql).fetchall()
        conn.commit()
        return rows


async def test_ready_pieces_go_back_into_the_queue_and_only_they(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    config = _config(db)
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    _run(
        db, "INSERT INTO video_links (id, url, active) VALUES (1, 'a', 1), (2, 'b', 1), (3, 'c', 1)"
    )
    _run(
        db,
        "INSERT INTO video_peeks (link_id, state, token, attempts, next_at, error) VALUES "
        "(1, 'ready', 'tok1', 1, NULL, ''), (2, 'big', NULL, 1, NULL, ''), "
        "(3, 'off', NULL, 0, NULL, '')",
    )
    await asyncio.to_thread(command.upgrade, config, THIS)
    assert _run(db, ROWS) == [
        (1, "failed", "tok1", 0, "2000-01-01 00:00:00", "recut: weaker blur"),
        (2, "big", None, 1, None, ""),
        (3, "off", None, 0, None, ""),
    ]
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _run(db, ROWS)[0][1] == "failed"

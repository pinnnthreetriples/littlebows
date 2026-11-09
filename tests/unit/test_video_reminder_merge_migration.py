import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory

from shop_bot.db.migrate import ALEMBIC_INI, upgrade
from tests.unit.test_migrations import _migrate

COMMON = "b5d2e8f1a374"
VIDEO = "b8f2a7c5d901"
REMINDER = "c6b4e2a9d701"
POST = "https://t.me/testchannel/42"


def test_migrations_have_one_unambiguous_head() -> None:
    scripts = ScriptDirectory.from_config(Config(str(ALEMBIC_INI)))
    assert len(scripts.get_heads()) == 1


def _seed(path: Path) -> None:
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO users (id,first_name,blocked,luck_reminder) VALUES (1,'Buyer',0,0)")
        db.execute("INSERT INTO video_links (id,url) VALUES (1,?)", (POST,))
        db.execute(
            "INSERT INTO orders (id,user_id,product_name,price_cents,discount_cents,"
            "total_cents,status,content,source) "
            "VALUES (1,1,'Video',100,0,100,'delivered',?,'video')",
            (POST,),
        )
        db.execute("INSERT INTO video_issues (user_id,link_id,order_id) VALUES (1,1,1)")
        db.execute(
            "INSERT INTO invoices (id,user_id,kind,item,method,status,cents,stars,order_id) "
            "VALUES (1,1,'video',1,'stars','delivered',100,80,1)"
        )
        db.execute(
            "INSERT INTO screens (id,key,title,text,entities) "
            "VALUES (501,'luck_reminder','Reminder','Own text','[]')"
        )
        db.executemany(
            "INSERT INTO buttons (screen_id,row,pos,text,action,visible) VALUES (501,?,0,?,?,1)",
            [
                (0, "Play", "slot:play"),
                (1, "Off", "sys:luck_remind_off"),
                (2, "On", "sys:luck_remind_on"),
            ],
        )


def _delivery(path: Path) -> tuple:
    with closing(sqlite3.connect(path)) as db:
        return db.execute(
            "SELECT order_id,position,url,link_id,status,attempts,"
            "file_id,slot_message_id,sent_message_id FROM video_deliveries"
        ).fetchone()


@pytest.mark.parametrize("start", [COMMON, REMINDER, VIDEO, "heads"])
async def test_upgrade_from_either_branch_keeps_orders_history_and_preferences(
    tmp_path: Path, start: str
) -> None:
    path = tmp_path / "shop.db"
    url = f"sqlite+aiosqlite:///{path}"
    await asyncio.to_thread(_migrate, url, COMMON)
    _seed(path)
    # Explicit leaves also represent a database on which both branches were already applied.
    if start == "heads":
        await asyncio.to_thread(_migrate, url, VIDEO)
        await asyncio.to_thread(_migrate, url, REMINDER)
    else:
        await asyncio.to_thread(_migrate, url, start)
    before = None
    if start in (VIDEO, "heads"):
        with closing(sqlite3.connect(path)) as db, db:
            db.execute(
                "UPDATE video_deliveries SET status='sent',attempts=7,"
                "file_id='immutable-snapshot',slot_message_id=41,sent_message_id=41"
            )
        before = _delivery(path)
    await upgrade(url)
    assert _delivery(path) == (before or (1, 0, POST, 1, "uncertain", 0, None, None, None))
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT user_id,link_id,order_id FROM video_issues").fetchall() == [
            (1, 1, 1)
        ]
        assert db.execute("SELECT total_cents,content FROM orders").fetchall() == [(100, POST)]
        assert db.execute("SELECT cents,stars,order_id FROM invoices").fetchall() == [(100, 80, 1)]
        assert db.execute("SELECT luck_reminder FROM users").fetchall() == [(0,)]
        assert db.execute("SELECT link_id FROM video_aliases WHERE url=?", (POST,)).fetchall() == [
            (1,)
        ]
        assert db.execute("SELECT text FROM screens WHERE id=501").fetchone() == ("Own text",)
        assert db.execute("SELECT action FROM buttons WHERE screen_id=501").fetchall() == [
            ("slot:play",)
        ]
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
    delivered = _delivery(path)
    await upgrade(url)
    assert _delivery(path) == delivered

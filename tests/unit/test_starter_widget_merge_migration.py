"""Both deployed migration branches converge without losing their independent data."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory

from shop_bot.db.migrate import ALEMBIC_INI, upgrade
from tests.unit.test_migrations import _up

COMMON = "s2supportscreen"
STARTER = "s4videosource"
WIDGET = "w1videowidget"
MERGE = "s5videomerge"


def _rows(path: Path, statement: str) -> list[tuple]:
    with closing(sqlite3.connect(path)) as db:
        return db.execute(statement).fetchall()


def _seed(path: Path) -> None:
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO users (id,first_name,blocked) VALUES (1,'Buyer',0)")
        db.execute("INSERT INTO video_links (id,url) VALUES (1,'https://t.me/c/123/1')")
        db.execute("INSERT INTO video_issues (user_id,link_id) VALUES (1,1)")
        db.execute(
            "INSERT INTO invoices (id,user_id,kind,item,method,status,cents,stars) "
            "VALUES (1,1,'video',1,'stars','paid',100,80)"
        )


def _seed_branches(path: Path) -> None:
    tables = {row[0] for row in _rows(path, "SELECT name FROM sqlite_master WHERE type='table'")}
    with closing(sqlite3.connect(path)) as db, db:
        if "video_starter_plans" in tables:
            db.execute("UPDATE video_starter_plans SET target_count=1 WHERE user_id=1")
            db.execute("INSERT INTO video_starter_items (user_id,position,link_id) VALUES (1,0,1)")
            db.execute("INSERT INTO video_starter_slots (position,link_id) VALUES (0,1)")
            db.execute("UPDATE video_links SET starter_only=1")
        if "video_widget_cards" in tables:
            db.execute("UPDATE users SET video_ui='widget'")
            db.execute(
                "INSERT INTO video_widget_cards (user_id,chat_id,message_id,lang,template_version,"
                "status,rev,count,invoice_id,op_nonce,op_status) "
                "VALUES (1,1,42,'ru',1,'active',3,1,1,'nonce','done')"
            )


def test_starter_and_widget_migrations_have_one_head() -> None:
    scripts = ScriptDirectory.from_config(Config(str(ALEMBIC_INI)))
    assert scripts.get_heads() == [MERGE]
    assert set(scripts.get_revision(MERGE).down_revision) == {STARTER, WIDGET}


@pytest.mark.parametrize("start", [COMMON, "s3videostarter", STARTER, WIDGET, "both"])
async def test_upgrade_from_either_branch_preserves_archive_plans_and_cards(tmp_path, start):
    path = tmp_path / "shop.db"
    url = f"sqlite+aiosqlite:///{path}"
    await _up(url, COMMON)
    _seed(path)
    for revision in (STARTER, WIDGET) if start == "both" else (start,):
        await _up(url, revision)
    _seed_branches(path)
    has_starter = start in ("s3videostarter", STARTER, "both")
    has_widget = start in (WIDGET, "both")
    await upgrade(url)
    await upgrade(url)
    assert _rows(path, "SELECT version_num FROM alembic_version") == [(MERGE,)]
    assert _rows(path, "SELECT url,starter_only FROM video_links") == [
        ("https://t.me/c/123/1", int(has_starter))
    ]
    assert _rows(path, "SELECT user_id,link_id FROM video_issues") == [(1, 1)]
    assert _rows(path, "SELECT status,cents,stars FROM invoices") == [("paid", 100, 80)]
    assert _rows(path, "SELECT user_id,target_count FROM video_starter_plans") == [
        (1, int(has_starter))
    ]
    assert _rows(path, "SELECT user_id,position,link_id FROM video_starter_items") == (
        [(1, 0, 1)] if has_starter else []
    )
    assert _rows(path, "SELECT message_id,rev,invoice_id,op_nonce FROM video_widget_cards") == (
        [(42, 3, 1, "nonce")] if has_widget else []
    )
    assert _rows(path, "SELECT video_ui FROM users") == [("widget" if has_widget else None,)]
    assert _rows(path, "PRAGMA foreign_key_check") == []


@pytest.mark.parametrize("target", [STARTER, WIDGET])
async def test_downgrading_merge_preserves_both_parent_branches(tmp_path, target):
    path = tmp_path / "shop.db"
    url = f"sqlite+aiosqlite:///{path}"
    await upgrade(url)
    _seed(path)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO video_starter_plans (user_id,target_count) VALUES (1,0)")
    _seed_branches(path)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, target)
    assert set(_rows(path, "SELECT version_num FROM alembic_version")) == {(STARTER,), (WIDGET,)}
    assert _rows(path, "SELECT url FROM video_links") == [("https://t.me/c/123/1",)]
    tables = {row[0] for row in _rows(path, "SELECT name FROM sqlite_master WHERE type='table'")}
    assert {"video_starter_plans", "video_widget_cards"} <= tables
    assert _rows(path, "SELECT user_id,position,link_id FROM video_starter_items") == [(1, 0, 1)]
    assert _rows(path, "SELECT message_id,rev,invoice_id FROM video_widget_cards") == [(42, 3, 1)]
    await upgrade(url)
    assert _rows(path, "SELECT version_num FROM alembic_version") == [(MERGE,)]

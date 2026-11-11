import asyncio
import sqlite3
from contextlib import closing

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI, upgrade
from tests.unit.test_migrations import _up


async def test_migration_preserves_existing_archive_and_starts_disabled(tmp_path):
    path = tmp_path / "starter.db"
    url = f"sqlite+aiosqlite:///{path}"
    await _up(url, "s2supportscreen")
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO users (id,first_name,blocked) VALUES (1,'Buyer',0)")
        db.execute("INSERT INTO video_links (id,url) VALUES (1,'https://t.me/c/123/1')")
        db.execute("INSERT INTO video_issues (user_id,link_id) VALUES (1,1)")
    await upgrade(url)
    await upgrade(url)
    with closing(sqlite3.connect(path)) as db, db:
        assert db.execute("SELECT url,starter_only FROM video_links").fetchall() == [
            ("https://t.me/c/123/1", 0)
        ]
        assert db.execute("SELECT user_id,link_id FROM video_issues").fetchall() == [(1, 1)]
        assert db.execute("SELECT user_id,target_count FROM video_starter_plans").fetchall() == [
            (1, 0)
        ]
        db.execute("UPDATE video_starter_plans SET target_count=1 WHERE user_id=1")
        db.execute("INSERT INTO video_starter_items (user_id,position,link_id) VALUES (1,0,1)")
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    with pytest.raises(RuntimeError, match="frozen buyer sequences"):
        await asyncio.to_thread(command.downgrade, config, "s2supportscreen")
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT user_id,link_id FROM video_starter_items").fetchall() == [(1, 1)]


async def test_unused_feature_can_be_downgraded_without_losing_videos(tmp_path):
    path = tmp_path / "unused.db"
    url = f"sqlite+aiosqlite:///{path}"
    await upgrade(url)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute(
            "INSERT INTO video_links (id,url,starter_only) VALUES (1,'https://t.me/c/123/1',1)"
        )
        db.execute("INSERT INTO video_starter_slots (position,link_id) VALUES (0,1)")
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, "s2supportscreen")
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT url FROM video_links").fetchall() == [("https://t.me/c/123/1",)]
        assert "starter_only" not in [
            row[1] for row in db.execute("PRAGMA table_info(video_links)")
        ]


async def test_migration_excludes_already_paid_buyers_waiting_for_fulfilment(tmp_path):
    path = tmp_path / "paid.db"
    url = f"sqlite+aiosqlite:///{path}"
    await _up(url, "s2supportscreen")
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO users (id,first_name,blocked) VALUES (1,'Buyer',0)")
        db.execute(
            "INSERT INTO invoices (user_id,kind,item,method,status,cents,stars) "
            "VALUES (1,'video',5,'stars','paid',500,400)"
        )
    await upgrade(url)
    with closing(sqlite3.connect(path)) as db:
        assert db.execute(
            "SELECT user_id,target_count,next_position FROM video_starter_plans"
        ).fetchall() == [(1, 0, 0)]
        assert db.execute("SELECT status FROM invoices").fetchall() == [("paid",)]


async def test_migration_excludes_old_game_gifts_but_not_empty_game_results(tmp_path):
    path = tmp_path / "gifts.db"
    url = f"sqlite+aiosqlite:///{path}"
    await _up(url, "s2supportscreen")
    with closing(sqlite3.connect(path)) as db, db:
        db.executemany(
            "INSERT INTO users (id,first_name,blocked) VALUES (?,'Player',0)", [(1,), (2,)]
        )
        db.execute(
            "INSERT INTO orders (user_id,product_name,price_cents,discount_cents,total_cents,status,content,source) "
            "VALUES (1,'Gift',0,0,0,'delivered','video','game')"
        )
        db.execute(
            "INSERT INTO game_plays (user_id,game_id,videos_count,tries_count,free,request_id,result) "
            "VALUES (2,1,0,0,1,'empty','{}')"
        )
    await upgrade(url)
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT user_id,target_count FROM video_starter_plans").fetchall() == [
            (1, 0)
        ]

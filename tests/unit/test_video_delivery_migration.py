import asyncio
import sqlite3
from contextlib import closing

from shop_bot.db.migrate import upgrade
from tests.unit.test_migrations import _migrate


async def test_legacy_unknown_sends_are_not_replayed_and_history_survives(tmp_path):
    path = tmp_path / "legacy.db"
    url = f"sqlite+aiosqlite:///{path}"
    await asyncio.to_thread(_migrate, url, "b5d2e8f1a374")
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO users (id, first_name, blocked) VALUES (1,'Buyer',0)")
        db.execute("INSERT INTO video_links (id,url) VALUES (1,'https://t.me/c/123/1')")
        for n in (1, 2):
            db.execute(
                "INSERT INTO orders (id,user_id,product_name,price_cents,discount_cents,"
                "total_cents,status,content,source) VALUES (?,1,'Video',100,0,100,"
                "'delivered','https://t.me/c/123/1','video')",
                (n,),
            )
            db.execute("INSERT INTO video_issues (user_id,link_id,order_id) VALUES (1,1,?)", (n,))
            db.execute(
                "INSERT INTO invoices (id,user_id,kind,item,method,status,cents,stars,order_id) "
                "VALUES (?,1,'video',1,'stars','delivered',100,80,?)",
                (n, n),
            )
        db.execute("UPDATE invoices SET notified_at=CURRENT_TIMESTAMP WHERE id=2")
    await upgrade(url)
    await upgrade(url)
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT order_id,status FROM video_deliveries").fetchall() == [
            (1, "uncertain")
        ]
        assert db.execute("SELECT id,status FROM invoices ORDER BY id").fetchall() == [
            (1, "delivering"),
            (2, "delivered"),
        ]
        assert db.execute("SELECT count(*) FROM video_issues").fetchone()[0] == 2
        assert db.execute("SELECT active FROM video_links").fetchone()[0] == 1

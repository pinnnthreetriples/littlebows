import asyncio
import sqlite3
from contextlib import closing
from datetime import timedelta

import pytest
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import CopyMessage, EditMessageMedia
from sqlalchemy import select

from shop_bot.db.migrate import upgrade
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.repos.uow import Uow
from shop_bot.services import video_delivery
from shop_bot.services.channel_posts import ChannelVideo
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import RecordingSession
from tests.unit.test_migrations import _migrate
from tests.unit.video_delivery_fakes import bot_with

PUBLIC = "https://t.me/oldchannel/1"
PRIVATE = "https://t.me/c/1234567890/1"


async def _legacy(path, *, mixed=False):
    url = f"sqlite+aiosqlite:///{path}"
    await asyncio.to_thread(_migrate, url, "b5d2e8f1a374")
    content = f"https://cloud.mail.ru/public/asset\n{PUBLIC}" if mixed else PUBLIC
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO users (id,first_name,blocked) VALUES (1,'Buyer',0)")
        db.execute("INSERT INTO video_links (id,url) VALUES (1,?)", (PUBLIC,))
        db.execute(
            "INSERT INTO orders (id,user_id,product_name,price_cents,discount_cents,"
            "total_cents,status,content,source) "
            "VALUES (1,1,'Video',100,0,100,'delivered',?,'video')",
            (content,),
        )
        if mixed:
            db.execute(
                "INSERT INTO video_links (id,url) VALUES (2,'https://cloud.mail.ru/public/asset')"
            )
            db.execute("INSERT INTO video_issues (user_id,link_id,order_id) VALUES (1,2,1)")
        db.execute("INSERT INTO video_issues (user_id,link_id,order_id) VALUES (1,1,1)")
        db.execute(
            "INSERT INTO invoices (id,user_id,kind,item,method,status,cents,stars,order_id) "
            "VALUES (1,1,'video',1,'stars','delivered',100,80,1)"
        )
    return url


async def _applied_a1(path, *, canonical=False, mixed=False):
    url = await _legacy(path, mixed=mixed)
    await asyncio.to_thread(_migrate, url, "a1f8c2d4e690")
    # Simulate the original, already released a1 backfill that omitted link_id.
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("UPDATE video_deliveries SET link_id=NULL")
        if canonical:
            db.execute(
                "UPDATE video_links SET url=?,file_id='cached-file',media_kind='video' WHERE id=1",
                (PRIVATE,),
            )
    return url


async def test_a1_pins_the_legacy_delivery_to_its_archive_identity(tmp_path):
    path = tmp_path / "legacy.db"
    url = await _legacy(path)
    await asyncio.to_thread(_migrate, url, "a1f8c2d4e690")
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT link_id,status FROM video_deliveries").fetchall() == [
            (1, "uncertain")
        ]


class DeletedSourceSession(RecordingSession):
    async def make_request(self, bot, method, timeout=None):
        if isinstance(method, CopyMessage):
            raise TelegramBadRequest(method, "message to copy not found")
        return await super().make_request(bot, method, timeout)


@pytest.mark.parametrize("canonical_before_upgrade", [False, True])
async def test_applied_a1_recovers_cached_legacy_delivery_after_source_is_deleted(
    tmp_path, monkeypatch, canonical_before_upgrade
):
    path = tmp_path / "legacy.db"
    url = await _applied_a1(path, canonical=canonical_before_upgrade)
    await upgrade(url)
    await upgrade(url)
    engine = make_engine(url)
    maker = make_sessionmaker(engine)
    clock = [utc_now()]
    monkeypatch.setattr(video_delivery, "utc_now", lambda: clock[0])
    bot = bot_with(DeletedSourceSession())
    try:
        async with maker() as session:
            uow = Uow(session)
            row = await session.scalar(select(VideoDelivery))
            assert row.link_id == 1 and row.status == "uncertain"
            await uow.videos.capture(
                ChannelVideo(-1001234567890, 1, "oldchannel", "cached-file", "unique", "video")
            )
            assert await uow.deliveries.resolve(row.id, "pending", clock[0])
            await uow.commit()
        for _ in range(2):
            async with maker() as session:
                await video_delivery.run(Uow(session), bot)
            clock[0] += timedelta(seconds=2)
        async with maker() as session:
            row = await session.scalar(select(VideoDelivery))
            assert row.status == "sent" and row.file_id == "cached-file"
            assert (await Uow(session).orders.get(1)).status == "delivered"
        assert any(isinstance(method, EditMessageMedia) for method in bot.session.calls)
        assert not any(isinstance(method, CopyMessage) for method in bot.session.calls)
        with closing(sqlite3.connect(path)) as db:
            assert db.execute(
                "SELECT link_id FROM video_aliases WHERE url=?", (PUBLIC,)
            ).fetchone() == (1,)
    finally:
        await bot.session.close()
        await engine.dispose()


async def test_repair_counts_external_lines_when_matching_reservation_positions(tmp_path):
    path = tmp_path / "mixed.db"
    url = await _applied_a1(path, canonical=True, mixed=True)
    await upgrade(url)
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT position,link_id,file_id FROM video_deliveries").fetchall() == [
            (1, 1, "cached-file")
        ]


async def test_repair_does_not_guess_when_reservation_sequence_is_incomplete(tmp_path):
    path = tmp_path / "incomplete.db"
    url = await _applied_a1(path, canonical=True, mixed=True)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("DELETE FROM video_issues WHERE link_id=2")
    await upgrade(url)
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT link_id,file_id FROM video_deliveries").fetchone() == (None, None)
        assert (
            db.execute("SELECT link_id FROM video_aliases WHERE url=?", (PUBLIC,)).fetchone()
            is None
        )


async def test_repair_preserves_the_reserved_file_snapshot(tmp_path):
    path = tmp_path / "snapshot.db"
    url = await _applied_a1(path, canonical=True)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("UPDATE video_deliveries SET file_id='reserved-file',media_kind='document'")
    await upgrade(url)
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT link_id,file_id,media_kind FROM video_deliveries").fetchone() == (
            1,
            "reserved-file",
            "document",
        )


@pytest.mark.parametrize(
    ("attempts", "started", "initial", "expected"),
    [
        (0, None, "12:00:01", "12:00:30"),
        (1, None, "12:00:01", "12:00:01"),
        (0, "2026-11-09 12:00:00", "12:00:01", "12:00:01"),
        (0, None, "12:00:40", "12:00:40"),
    ],
)
async def test_upgrade_retains_the_reveal_deadline_of_an_unstarted_game(
    tmp_path, attempts, started, initial, expected
):
    path = tmp_path / "game.db"
    url = await _applied_a1(path)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("UPDATE orders SET source='game',created_at='2026-11-09 12:00:00'")
        db.execute(
            "UPDATE video_deliveries SET status='pending',attempts=?,started_at=?,next_attempt_at=?",
            (attempts, started, f"2026-11-09 {initial}"),
        )
    await upgrade(url)
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("SELECT next_attempt_at FROM video_deliveries").fetchone() == (
            f"2026-11-09 {expected}",
        )

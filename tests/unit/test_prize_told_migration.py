"""The migration of `orders.notified_at`, up and down on a database with orders of every status and
source: nobody gets an old prize again, and a prize still held at that moment is not lost."""

import asyncio
import sqlite3
from contextlib import closing
from datetime import timedelta
from itertools import product
from pathlib import Path

import pytest
from aiogram import Bot
from alembic import command
from alembic.config import Config
from sqlalchemy import select

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.db.models.shop import Order
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.repos.uow import Uow
from shop_bot.services.games.deliver import send_left, send_prize
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.unit.test_migrations import _migrate

BEFORE, REVISION = "zi1refundtold", "zj1prizetold"
STATUSES = ("pending", "delivering", "delivered", "done", "cancelled")
SOURCES = ("shop", "video", "premium", "gift", "game")
HELD = [("game", "pending"), ("game", "delivering")]


def _fill(db: Path, made: str) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (7, 'Аня', 0)")
        conn.executemany(
            "INSERT INTO orders (user_id, product_name, price_cents, discount_cents, total_cents,"
            " status, source, content, created_at) VALUES (7, '1 видео', 0, 0, 0, ?, ?, ?, ?)",
            [
                (status, source, f"https://mega.nz/{source}-{status}", made)
                for source, status in product(SOURCES, STATUSES)
            ],
        )


async def test_an_old_order_counts_as_told_and_the_table_keeps_its_trigger(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    made = f"{utc_now() - timedelta(minutes=10):%Y-%m-%d %H:%M:%S}"  # the job would still take it
    _fill(db, made)

    def dump() -> list[str]:
        with closing(sqlite3.connect(db)) as conn:
            return [line for line in conn.iterdump() if "alembic_version" not in line]

    before = dump()
    await asyncio.to_thread(_migrate, url, REVISION)
    changed = [line for line in dump() if line not in before]
    assert [
        line[:60]
        for line in changed
        if not line.startswith(('CREATE TABLE "orders"', 'INSERT INTO "orders"'))
    ] == []
    with closing(sqlite3.connect(db)) as conn, conn:
        rows = conn.execute("SELECT source, status, notified_at FROM orders").fetchall()
        assert {(source, status) for source, status, told in rows if told is None} == set(HELD)
        assert {told for *_, told in rows if told is not None} == {made}
        with pytest.raises(sqlite3.IntegrityError, match="orders are never deleted"):
            conn.execute("DELETE FROM orders")

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert dump() == before


async def test_after_it_no_old_order_is_sent_and_a_held_prize_still_is(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _fill(db, f"{utc_now() - timedelta(minutes=10):%Y-%m-%d %H:%M:%S}")
    await asyncio.to_thread(_migrate, url, "head")
    telegram = RecordingSession()
    bot = Bot(TEST_TOKEN, session=telegram)
    engine = make_engine(url)
    maker = make_sessionmaker(engine)
    try:
        async with maker() as session:
            await send_left(Uow(session), bot, maker)
        assert telegram.calls == []
        async with maker() as session:  # the player chose what to keep after the deploy
            held = select(Order).where(Order.source == "game", Order.status == "pending")
            order = await session.scalar(held)
            assert order is not None
            order.status = "delivered"
            await session.commit()
        await send_prize(bot, maker, order.id)
        async with maker() as session:
            await send_left(Uow(session), bot, maker)
        assert len(telegram.calls) == 1
    finally:
        await engine.dispose()

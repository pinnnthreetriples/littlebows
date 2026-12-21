"""zb7roomtop: the room's wheel loses its 2500 and 10 000 star sectors; their weight goes to the
100-star one and the places are renumbered. zb8room8: that wheel gets the 500 and 250 star
sectors. A wheel the owner made his own stays as it is."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services.games.economics import room_average
from shop_bot.services.seed_wallet import ROOM_SECTORS

BEFORE, THIS, NEXT = "zb6stoploss", "zb7roomtop", "zb8room8"
ZB7 = [(100, 6830), (200, 450), (125, 1600), (750, 60), (150, 900), (350, 160)]
SHIPPED = [(10000, 2), (100, 6800), (200, 450), (125, 1600), (750, 60), (150, 900), (2500, 28)]
SHIPPED.append((350, 160))
READ = "SELECT id, stars, weight FROM room_sectors ORDER BY id"


async def _migrated(
    db: Path, wheel: list[tuple[int, int]], start: str = BEFORE, to: str = THIS
) -> list[tuple[int, int, int]]:
    """The wheel after the migration `to`, having been `wheel` at `start`."""
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    await asyncio.to_thread(command.upgrade, config, start)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM room_sectors")
        conn.executemany(
            "INSERT INTO room_sectors (id, stars, weight) VALUES (?, ?, ?)",
            [(n, stars, weight) for n, (stars, weight) in enumerate(wheel, start=1)],
        )
    await asyncio.to_thread(command.upgrade, config, to)
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(READ).fetchall()


async def test_the_shipped_wheel_becomes_the_new_one(tmp_path: Path) -> None:
    got = await _migrated(tmp_path / "shipped.db", SHIPPED)
    assert got == [(n, stars, weight) for n, (stars, weight) in enumerate(ZB7, start=1)]
    assert sum(w for _, _, w in got) == sum(w for _, w in SHIPPED)  # no weight is lost
    assert room_average(ZB7) == pytest.approx(120.9)


async def test_then_it_gets_250_and_500_and_keeps_its_average(tmp_path: Path) -> None:
    got = await _migrated(tmp_path / "eight.db", ZB7, THIS, NEXT)
    assert got == [(n, stars, weight) for n, (stars, weight) in enumerate(ROOM_SECTORS, start=1)]
    assert sum(w for _, _, w in got) == sum(w for _, w in ZB7)
    assert room_average(ROOM_SECTORS) == pytest.approx(120.9)


async def test_a_wheel_changed_since_stays_without_the_new_sectors(tmp_path: Path) -> None:
    own = [*ZB7[:-1], (350, 161)]
    got = await _migrated(tmp_path / "own8.db", own, THIS, NEXT)
    assert got == [(n, stars, weight) for n, (stars, weight) in enumerate(own, start=1)]


@pytest.mark.parametrize(
    "wheel",
    [
        [(50, 1), (200, 1), (300, 1), (10000, 1), (2500, 1)],  # no 100-star sector to take it
        [(100, 5), (200, 1), (300, 1), (10000, 1)],  # fewer than 4 sectors would be left
        [(100, 5), (200, 1), (300, 1), (400, 1)],  # nothing huge
    ],
)
async def test_the_owners_own_wheel_stays(tmp_path: Path, wheel: list[tuple[int, int]]) -> None:
    got = await _migrated(tmp_path / "own.db", wheel)
    assert got == [(n, stars, weight) for n, (stars, weight) in enumerate(wheel, start=1)]


async def test_one_huge_sector_alone_goes_too(tmp_path: Path) -> None:
    wheel = [(100, 5), (200, 1), (10000, 2), (300, 1), (400, 1)]
    assert await _migrated(tmp_path / "one.db", wheel) == [
        (1, 100, 7),
        (2, 200, 1),
        (3, 300, 1),
        (4, 400, 1),
    ]

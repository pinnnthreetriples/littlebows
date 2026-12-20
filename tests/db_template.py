"""One empty-schema and one seeded database per test process. Each test's in-memory database
starts as a copy of one of them (sqlite3 backup: a millisecond instead of create_all and seed)."""

import asyncio
import sqlite3
from contextlib import closing
from datetime import UTC, datetime, tzinfo
from pathlib import Path
from typing import Any

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from shop_bot.db.base import Base
from shop_bot.db.models.content import Setting
from shop_bot.db.session import make_sessionmaker
from shop_bot.services import seed

STAMP = datetime(2000, 1, 1)  # «now» while the template is seeded: each copy gets its own now


class _Stamped(datetime):
    @classmethod
    def now(cls, tz: tzinfo | None = None) -> "_Stamped":
        return cls(STAMP.year, STAMP.month, STAMP.day, tzinfo=tz)


def build(folder: Path) -> tuple[Path, Path]:
    """The schema and the seeded file; seed's own clock reads STAMP meanwhile."""
    schema, seeded = folder / "schema.db", folder / "seeded.db"
    real = seed.datetime
    seed.datetime = _Stamped
    try:
        asyncio.run(_build(schema, seeded))
    finally:
        seed.datetime = real
    return schema, seeded


async def _build(schema: Path, seeded: Path) -> None:
    engine = create_async_engine(f"sqlite+aiosqlite:///{schema.as_posix()}")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await engine.dispose()
    backup(schema, seeded)
    engine = create_async_engine(f"sqlite+aiosqlite:///{seeded.as_posix()}")
    async with make_sessionmaker(engine)() as session:
        await seed.seed(session)
    await engine.dispose()


def copy_of(template: Path) -> type[sqlite3.Connection]:
    """A connection class for `sqlite3.connect(factory=...)`: it opens as a copy of `template`."""

    class Copy(sqlite3.Connection):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            super().__init__(*args, **kwargs)
            with closing(sqlite3.connect(template)) as source:
                source.backup(self)

    return Copy


async def now_in_settings(engine: AsyncEngine) -> None:
    """What seed stamped with its clock reads the time this test began, as a fresh seed would."""
    now = datetime.now(UTC).replace(tzinfo=None).isoformat()
    async with engine.begin() as conn:
        await conn.execute(
            update(Setting).where(Setting.value == STAMP.isoformat()).values(value=now)
        )


def backup(source: Path, target: Path) -> None:
    with closing(sqlite3.connect(source)) as src, closing(sqlite3.connect(target)) as dst:
        src.backup(dst)

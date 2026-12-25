"""One SQL dialect and one store of compiled statements for every engine of a test process.

SQLAlchemy keeps the text it compiled for a statement per engine. The bot has one engine for its
whole life and compiles a statement once; each test opens engines of its own and compiled every
statement again. The connections, the pools and the files stay each test's own."""

import asyncio
from collections.abc import Callable
from typing import Any

from sqlalchemy.engine import Dialect
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

Create = Callable[..., AsyncEngine]


def shared(real: Create = create_async_engine) -> Create:
    dialect = asyncio.run(_connected(real))
    compiled: dict[Any, Any] = {}  # the dialect is a part of its keys

    def create(url: str, **kwargs: Any) -> AsyncEngine:
        engine = real(url, **kwargs)
        sync = engine.sync_engine
        if type(sync.dialect) is type(dialect):
            sync.dialect = sync.pool._dialect = dialect
            sync.update_execution_options(compiled_cache=compiled)
        return engine

    return create


async def _connected(real: Create) -> Dialect:
    """A dialect reads the version and the settings of its database at the first connection."""
    engine = real("sqlite+aiosqlite://")
    async with engine.connect():
        pass
    await engine.dispose()
    return engine.sync_engine.dialect

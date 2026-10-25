from collections.abc import Mapping
from typing import Any

from aiogram.exceptions import DataNotDictLikeError
from aiogram.fsm.state import State
from aiogram.fsm.storage.base import BaseStorage, StateType, StorageKey
from sqlalchemy import JSON, String
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from shop_bot.db.session import make_engine, make_sessionmaker

FSM_URL = "sqlite+aiosqlite:///data/fsm.db"


class _Base(DeclarativeBase):
    pass


class FsmRecord(_Base):
    """A chat's unfinished step: aiogram FSM state and data."""

    __tablename__ = "fsm_states"

    key: Mapped[str] = mapped_column(String(128), primary_key=True)
    state: Mapped[str | None] = mapped_column(String(128))
    data: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


def _key(key: StorageKey) -> str:
    parts = (key.bot_id, key.chat_id, key.user_id, key.thread_id, key.business_connection_id)
    return ":".join("" if p is None else str(p) for p in parts) + f":{key.destiny}"


class DbStorage(BaseStorage):
    """Keeps unfinished steps in their own SQLite file, so a bot restart does not drop them.

    A separate file, not the shop database: handlers save steps while their own write
    transaction is open, and SQLite allows one writer per file."""

    def __init__(self, url: str = FSM_URL) -> None:
        self._engine = make_engine(url)
        self._maker = make_sessionmaker(self._engine)
        self._ready = False

    async def _session(self):
        if not self._ready:
            async with self._engine.begin() as conn:
                await conn.run_sync(_Base.metadata.create_all)
            self._ready = True
        return self._maker()

    async def _save(self, key: StorageKey, **fields: Any) -> None:
        row = {"key": _key(key), "state": None, "data": {}} | fields
        stmt = insert(FsmRecord).values(row)
        stmt = stmt.on_conflict_do_update(index_elements=["key"], set_=fields)
        async with await self._session() as session:
            await session.execute(stmt)
            await session.commit()

    async def _load(self, key: StorageKey) -> FsmRecord | None:
        async with await self._session() as session:
            return await session.get(FsmRecord, _key(key))

    async def set_state(self, key: StorageKey, state: StateType = None) -> None:
        await self._save(key, state=state.state if isinstance(state, State) else state)

    async def get_state(self, key: StorageKey) -> str | None:
        row = await self._load(key)
        return row.state if row else None

    async def set_data(self, key: StorageKey, data: Mapping[str, Any]) -> None:
        if not isinstance(data, dict):
            msg = f"Data must be a dict or dict-like object, got {type(data).__name__}"
            raise DataNotDictLikeError(msg)
        await self._save(key, data=dict(data))

    async def get_data(self, key: StorageKey) -> dict[str, Any]:
        row = await self._load(key)
        return dict(row.data) if row else {}

    async def close(self) -> None:
        await self._engine.dispose()

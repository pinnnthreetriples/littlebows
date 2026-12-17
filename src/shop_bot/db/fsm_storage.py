import asyncio
import json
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
REMEMBERED = 5000  # chats whose step is kept in memory as well; the oldest noted go first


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
    transaction is open, and SQLite allows one writer per file.

    This storage is the file's only writer, so it also remembers what it read and wrote: a tap
    asks for the step several times (the dispatcher, the screens' slots, the handler) and reads it
    once, and a save that changes nothing is not written. What is remembered is the JSON the file
    has, so a step read from memory is exactly the one the file would give."""

    def __init__(self, url: str = FSM_URL) -> None:
        self._engine = make_engine(url)
        self._maker = make_sessionmaker(self._engine)
        self._ready = False
        self._known: dict[str, tuple[str | None, str]] = {}  # key → (state, data as JSON)
        self._writing = asyncio.Lock()  # saves in the order they reach the file
        self._writes = 0

    async def _session(self):
        if not self._ready:
            async with self._engine.begin() as conn:
                await conn.run_sync(_Base.metadata.create_all)
            self._ready = True
        return self._maker()

    def _remember(self, name: str, record: tuple[str | None, str] | None) -> None:
        self._known.pop(name, None)
        if record is None:
            return
        self._known[name] = record
        if len(self._known) > REMEMBERED:
            del self._known[next(iter(self._known))]

    async def _save(self, key: StorageKey, **fields: Any) -> None:
        name = _key(key)
        async with self._writing:
            known = self._known.get(name)
            after = None
            if known is not None:
                data = json.dumps(fields["data"]) if "data" in fields else known[1]
                after = (fields.get("state", known[0]), data)
                if after == known:
                    return  # the file has it already
            row = {"key": name, "state": None, "data": {}} | fields
            stmt = insert(FsmRecord).values(row)
            stmt = stmt.on_conflict_do_update(index_elements=["key"], set_=fields)
            try:
                async with await self._session() as session:
                    await session.execute(stmt)
                    await session.commit()
            finally:
                self._writes += 1
            self._remember(name, after)

    async def _load(self, key: StorageKey) -> tuple[str | None, str]:
        name = _key(key)
        if name in self._known:
            return self._known[name]
        writes, busy = self._writes, self._writing.locked()
        async with await self._session() as session:
            row = await session.get(FsmRecord, name)
        record = (row.state, json.dumps(row.data or {})) if row else (None, "{}")
        if not busy and writes == self._writes:  # no save could have changed it meanwhile
            self._remember(name, record)
        return record

    async def set_state(self, key: StorageKey, state: StateType = None) -> None:
        await self._save(key, state=state.state if isinstance(state, State) else state)

    async def get_state(self, key: StorageKey) -> str | None:
        return (await self._load(key))[0]

    async def set_data(self, key: StorageKey, data: Mapping[str, Any]) -> None:
        if not isinstance(data, dict):
            msg = f"Data must be a dict or dict-like object, got {type(data).__name__}"
            raise DataNotDictLikeError(msg)
        await self._save(key, data=dict(data))

    async def get_data(self, key: StorageKey) -> dict[str, Any]:
        return json.loads((await self._load(key))[1])

    async def close(self) -> None:
        await self._engine.dispose()

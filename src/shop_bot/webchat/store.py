"""The web chat's messages and keyboards, in a SQLite file of their own.

A separate file, not the shop database: the bot's handlers send messages while their own write
transaction is open, and SQLite allows one writer per file (as db/fsm_storage.py)."""

from typing import Any

from sqlalchemy import JSON, BigInteger, Integer, delete, select, update
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from shop_bot.db.session import make_engine, make_sessionmaker

STORE_URL = "sqlite+aiosqlite:///data/web_chat.db"
KEEP = 200  # messages per user; older ones are dropped
HISTORY = 100  # what a page that opens gets
WAITING = 10  # calls a guest leaves for Telegram (guests.py); older ones are dropped


class _Base(DeclarativeBase):
    pass


class Message(_Base):
    __tablename__ = "web_messages"
    # Ids never come back after a deletion: the bot deletes messages by id later, and a reused
    # id would remove a newer message.
    __table_args__ = {"sqlite_autoincrement": True}

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, index=True)
    body: Mapped[dict[str, Any]] = mapped_column(JSON)


class Keyboard(_Base):
    """The keyboard under the input (a reply keyboard): rows of keys, {text, style?, icon?}."""

    __tablename__ = "web_keyboards"

    user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    rows: Mapped[list[list[dict[str, str]]]] = mapped_column(JSON)


class Waiting(_Base):
    """A call of the bot a guest's site could not make (an invoice, a protected video): it is
    made in Telegram once the guest opens the bot there (guests.py)."""

    __tablename__ = "web_waiting"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, index=True)
    call: Mapped[dict[str, Any]] = mapped_column(JSON)


class ChatStore:
    def __init__(self, url: str = STORE_URL) -> None:
        self._engine = make_engine(url)
        self._maker = make_sessionmaker(self._engine)
        self._ready = False

    async def _session(self):
        if not self._ready:
            async with self._engine.begin() as conn:
                await conn.run_sync(_Base.metadata.create_all)
            self._ready = True
        return self._maker()

    async def add(self, user_id: int, body: dict[str, Any]) -> int:
        async with await self._session() as session:
            message = Message(user_id=user_id, body=body)
            session.add(message)
            await session.flush()
            kept = await session.scalar(
                select(Message.id)
                .where(Message.user_id == user_id)
                .order_by(Message.id.desc())
                .offset(KEEP - 1)
                .limit(1)
            )
            if kept is not None:
                stale = (Message.user_id == user_id) & (Message.id < kept)
                await session.execute(delete(Message).where(stale))
            await session.commit()
            return message.id

    async def get(self, user_id: int, message_id: int) -> dict[str, Any] | None:
        async with await self._session() as session:
            found = await session.get(Message, message_id)
            return dict(found.body) if found is not None and found.user_id == user_id else None

    async def put(self, user_id: int, message_id: int, body: dict[str, Any]) -> bool:
        async with await self._session() as session:
            found = await session.get(Message, message_id)
            if found is None or found.user_id != user_id:
                return False
            found.body = body
            await session.commit()
            return True

    async def remove(self, user_id: int, message_id: int) -> bool:
        async with await self._session() as session:
            found = await session.get(Message, message_id)
            if found is None or found.user_id != user_id:
                return False
            await session.delete(found)
            await session.commit()
            return True

    async def history(self, user_id: int) -> list[tuple[int, dict[str, Any]]]:
        async with await self._session() as session:
            rows = await session.scalars(
                select(Message)
                .where(Message.user_id == user_id)
                .order_by(Message.id.desc())
                .limit(HISTORY)
            )
            return [(m.id, dict(m.body)) for m in reversed(list(rows))]

    async def clear(self, user_id: int) -> None:
        async with await self._session() as session:
            await session.execute(delete(Message).where(Message.user_id == user_id))
            await session.commit()

    async def keyboard(self, user_id: int) -> list[list[dict[str, str]]] | None:
        async with await self._session() as session:
            found = await session.get(Keyboard, user_id)
            return list(found.rows) if found is not None else None

    async def set_keyboard(self, user_id: int, rows: list[list[dict[str, str]]] | None) -> None:
        async with await self._session() as session:
            found = await session.get(Keyboard, user_id)
            if rows is None:
                if found is not None:
                    await session.delete(found)
            elif found is None:
                session.add(Keyboard(user_id=user_id, rows=rows))
            else:
                found.rows = rows
            await session.commit()

    async def wait(self, user_id: int, call: dict[str, Any]) -> None:
        """A newer invoice screen ("pay") replaces the older one: one invoice waits, not ten."""
        async with await self._session() as session:
            if call.get("pay"):
                for row in await session.scalars(select(Waiting).where(Waiting.user_id == user_id)):
                    if row.call.get("pay"):
                        await session.delete(row)
            session.add(Waiting(user_id=user_id, call=call))
            await session.flush()
            rows = await session.scalars(
                select(Waiting.id).where(Waiting.user_id == user_id).order_by(Waiting.id.desc())
            )
            stale = list(rows)[WAITING:]
            if stale:
                await session.execute(delete(Waiting).where(Waiting.id.in_(stale)))
            await session.commit()

    async def take_waiting(self, user_id: int) -> list[dict[str, Any]]:
        async with await self._session() as session:
            rows = list(
                await session.scalars(
                    select(Waiting).where(Waiting.user_id == user_id).order_by(Waiting.id)
                )
            )
            await session.execute(delete(Waiting).where(Waiting.user_id == user_id))
            await session.commit()
            return [dict(row.call) for row in rows]

    async def move(self, old_id: int, new_id: int) -> None:
        """The chat of `old_id` becomes `new_id`'s (a guest who went to Telegram); a keyboard the
        account already has stays."""
        async with await self._session() as session:
            await session.execute(
                update(Message).where(Message.user_id == old_id).values(user_id=new_id)
            )
            if await session.get(Keyboard, new_id) is None:
                await session.execute(
                    update(Keyboard).where(Keyboard.user_id == old_id).values(user_id=new_id)
                )
            await session.execute(delete(Keyboard).where(Keyboard.user_id == old_id))
            await session.commit()

    async def close(self) -> None:
        await self._engine.dispose()

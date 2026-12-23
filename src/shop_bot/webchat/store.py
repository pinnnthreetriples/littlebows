"""The web chat's messages and keyboards, in a SQLite file of their own.

A separate file, not the shop database: the bot's handlers send messages while their own write
transaction is open, and SQLite allows one writer per file (as db/fsm_storage.py).

It also keeps the custom emoji the bot has shown on the site (`EmojiId`): the site draws only
these (emoji_routes.py), so a stranger cannot make the server fetch and draw emoji of their
own. Every message and keyboard kept notes its emoji; the bot's screens note theirs a while
after the start (warm.py); the first start after this table appeared notes those of the messages
already kept."""

import asyncio
import time
from collections.abc import Iterable
from typing import Any

from sqlalchemy import JSON, BigInteger, Float, Integer, String, delete, func, select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.webchat.bodies import emoji_of, icons_of
from shop_bot.webchat.emoji import valid

STORE_URL = "sqlite+aiosqlite:///data/web_chat.db"
KEEP = 200  # messages per user; older ones are dropped
TRIM_EVERY = 20  # a user's adds between two drops: at most this many over KEEP meanwhile
HISTORY = 100  # what a page that opens gets
WAITING = 10  # calls a guest leaves for Telegram (guests.py); older ones are dropped
EMOJI_KEEP = 5000  # custom emoji ids; the first noted go first (a sent one is noted again)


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


class EmojiId(_Base):
    """A custom emoji the bot has shown on the site, and when it was first noted."""

    __tablename__ = "web_emoji"

    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    noted: Mapped[float] = mapped_column(Float, index=True)


async def _shown_before(session: AsyncSession) -> set[str]:
    """The custom emoji of the messages and keyboards kept: read once, streamed."""
    found: set[str] = set()
    async for body in await session.stream_scalars(
        select(Message.body).execution_options(yield_per=500)
    ):
        found |= emoji_of(body)
    for rows in await session.scalars(select(Keyboard.rows)):
        found |= icons_of(rows)
    return found


class ChatStore:
    def __init__(self, url: str = STORE_URL) -> None:
        self._engine = make_engine(url)
        self._maker = make_sessionmaker(self._engine)
        self._ready = False
        self._emoji: set[str] = set()
        self._preparing = asyncio.Lock()
        self._adds: dict[int, int] = {}  # user → adds since the last drop of old messages

    async def _prepare(self) -> None:
        async with self._preparing:  # the first calls come at once
            if self._ready:
                return
            async with self._engine.begin() as conn:
                await conn.run_sync(_Base.metadata.create_all)
            async with self._maker() as session:
                self._emoji = set(await session.scalars(select(EmojiId.id)))
                if not self._emoji:
                    await self._note(session, await _shown_before(session))
                    await session.commit()
            self._ready = True

    async def _session(self):
        await self._prepare()
        return self._maker()

    async def knows(self, emoji_id: str) -> bool:
        """Whether the bot has shown this custom emoji on the site."""
        await self._prepare()
        return emoji_id in self._emoji

    async def note_emoji(self, ids: Iterable[str]) -> None:
        async with await self._session() as session:
            await self._note(session, set(ids))
            await session.commit()

    async def _note(self, session: AsyncSession, ids: set[str]) -> None:
        """Notes the ids not noted yet, in `session`; the first noted go past EMOJI_KEEP."""
        new = {i for i in ids if valid(i)} - self._emoji
        if not new:
            return
        now = time.time()
        rows = [{"id": i, "noted": now} for i in new]
        await session.execute(insert(EmojiId).values(rows).on_conflict_do_nothing())
        self._emoji |= new
        over = (await session.scalar(select(func.count()).select_from(EmojiId)) or 0) - EMOJI_KEEP
        if over > 0:
            first = select(EmojiId.id).order_by(EmojiId.noted, EmojiId.id).limit(over)
            gone = set(await session.scalars(first))
            await session.execute(delete(EmojiId).where(EmojiId.id.in_(gone)))
            self._emoji -= gone

    async def add(self, user_id: int, body: dict[str, Any]) -> int:
        async with await self._session() as session:
            message = Message(user_id=user_id, body=body)
            session.add(message)
            await self._note(session, emoji_of(body))
            await session.flush()
            if self._trim_due(user_id):
                kept = (
                    select(Message.id)
                    .where(Message.user_id == user_id)
                    .order_by(Message.id.desc())
                    .offset(KEEP - 1)
                    .limit(1)
                    .scalar_subquery()
                )
                stale = (Message.user_id == user_id) & (Message.id < kept)
                await session.execute(delete(Message).where(stale))
            await session.commit()
            return message.id

    def _trim_due(self, user_id: int) -> bool:
        """The old messages are dropped on a user's first add after a start, then every
        TRIM_EVERY adds: one statement less per message."""
        adds = self._adds.get(user_id, 0)
        self._adds[user_id] = (adds + 1) % TRIM_EVERY
        return adds == 0

    async def get(self, user_id: int, message_id: int) -> dict[str, Any] | None:
        async with await self._session() as session:
            found = await session.get(Message, message_id)
            return dict(found.body) if found is not None and found.user_id == user_id else None

    async def put(self, user_id: int, message_id: int, body: dict[str, Any]) -> bool:
        async with await self._session() as session:
            mine = (Message.id == message_id) & (Message.user_id == user_id)
            result = await session.execute(update(Message).where(mine).values(body=body))
            if not getattr(result, "rowcount", 0):
                return False
            await self._note(session, emoji_of(body))
            await session.commit()
            return True

    async def remove(self, user_id: int, message_id: int) -> bool:
        async with await self._session() as session:
            mine = (Message.id == message_id) & (Message.user_id == user_id)
            result = await session.execute(delete(Message).where(mine))
            await session.commit()
            return bool(getattr(result, "rowcount", 0))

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
            await self._note(session, icons_of(rows or []))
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

    async def take_waiting(self, user_id: int) -> dict[str, Any] | None:
        """The oldest waiting call, stored no longer; None when none is left. One at a time, just
        before it is made: a stop loses none of the rest, and none is ever made twice."""
        async with await self._session() as session:
            first = select(func.min(Waiting.id)).where(Waiting.user_id == user_id)
            gone = delete(Waiting).where(Waiting.id == first.scalar_subquery())
            call = await session.scalar(gone.returning(Waiting.call))
            await session.commit()
            return None if call is None else dict(call)

    async def waiting_users(self) -> list[int]:
        async with await self._session() as session:
            return list(await session.scalars(select(Waiting.user_id).distinct()))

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

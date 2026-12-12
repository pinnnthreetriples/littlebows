"""The web chat keeps about KEEP messages a user: the old ones go every TRIM_EVERY new ones, and a
message is changed or removed only by its own user."""

from collections.abc import AsyncIterator

import pytest
from sqlalchemy import func, select

from shop_bot.webchat import store
from shop_bot.webchat.store import ChatStore

ME, OTHER = 5005, 6006


@pytest.fixture
async def chat(tmp_path) -> AsyncIterator[ChatStore]:
    kept = ChatStore(f"sqlite+aiosqlite:///{tmp_path / 'web.db'}")
    yield kept
    await kept.close()


def body(n: int) -> dict:
    return {"out": True, "text": str(n), "entities": [], "rows": [], "media": None}


async def _count(chat: ChatStore, user_id: int) -> int:
    async with await chat._session() as session:
        stmt = select(func.count()).where(store.Message.user_id == user_id)
        return int(await session.scalar(stmt) or 0)


async def test_old_messages_go_every_few_adds(chat, monkeypatch) -> None:
    monkeypatch.setattr(store, "KEEP", 5)
    monkeypatch.setattr(store, "TRIM_EVERY", 3)
    for n in range(12):
        await chat.add(ME, body(n))
    assert 5 <= await _count(chat, ME) < 5 + 3
    await chat.add(OTHER, body(0))  # another user's first add trims only theirs
    for _ in range(3):
        await chat.add(ME, body(99))
    assert await _count(chat, ME) <= 5 + 2
    history = [b["text"] for _, b in await chat.history(ME)]
    assert history[-1] == "99" and "0" not in history


async def test_a_message_is_changed_and_removed_only_by_its_user(chat) -> None:
    mine = await chat.add(ME, body(1))
    assert not await chat.put(OTHER, mine, body(2))
    assert not await chat.remove(OTHER, mine)
    assert await chat.get(ME, mine) == body(1)
    assert await chat.put(ME, mine, body(3))
    assert await chat.get(ME, mine) == body(3)
    assert await chat.remove(ME, mine)
    assert await chat.get(ME, mine) is None
    assert not await chat.remove(ME, mine)

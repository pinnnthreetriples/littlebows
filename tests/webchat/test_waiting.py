"""The calls that wait for a guest's Telegram (guests.py): what was not made is not lost, and
nothing is made twice."""

import asyncio
from collections.abc import AsyncIterator
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import SendMessage, TelegramMethod
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests
from shop_bot.webchat import guests
from shop_bot.webchat.chat import WebChat
from shop_bot.webchat.guests import Adoption
from shop_bot.webchat.hub import Hub
from shop_bot.webchat.store import ChatStore, Waiting
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.webchat.test_emoji import served
from tests.webchat.test_guests import GUEST, TG


class Telegram(RecordingSession):
    """`errors`: what sending a text raises; `then`: what else happens when a text is sent."""

    def __init__(self, **errors: BaseException) -> None:
        super().__init__()
        self.errors = errors
        self.then: dict[str, Any] = {}

    async def make_request(self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None):
        text = getattr(method, "text", "")
        if text in self.then:
            await self.then.pop(text)()
        if text in self.errors:
            self.calls.append(method)
            raise self.errors[text]
        return await super().make_request(bot, method, timeout)

    def texts(self) -> list[str]:
        return [c.text for c in self.calls if isinstance(c, SendMessage)]


@pytest.fixture(autouse=True)
def at_once(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(guests, "RESUME_SECONDS", 0)


@pytest.fixture
async def store(tmp_path) -> AsyncIterator[ChatStore]:
    store = ChatStore(f"sqlite+aiosqlite:///{tmp_path / 'web.db'}")
    yield store
    await store.close()


async def _wait(store: ChatStore, guest_id: int, *texts: str) -> None:
    for text in texts:
        call = {"type": "SendMessage", "data": {"chat_id": guest_id, "text": text}}
        await store.wait(guest_id, call)


async def _left(store: ChatStore, guest_id: int) -> list[str]:
    async with await store._session() as session:
        found = select(Waiting.call).where(Waiting.user_id == guest_id).order_by(Waiting.id)
        return [call["data"]["text"] for call in await session.scalars(found)]


async def _moved_guest(sessionmaker: async_sessionmaker) -> int:
    """A guest whose account is TG's already."""
    async with sessionmaker() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow)
        uow.add(User(id=TG, first_name="Таня"))
        await uow.flush()
        assert await web_guests.merge(uow, guest_id, TG) is web_guests.Merged.MOVED
        await uow.commit()
    return guest_id


@pytest.mark.parametrize(
    "error",
    [TelegramBadRequest(SendMessage(chat_id=TG, text="two"), "no"), RuntimeError("broken")],
    ids=["telegram", "anything else"],
)
async def test_the_second_call_fails_and_the_third_is_still_made(
    store: ChatStore, error: Exception
) -> None:
    telegram = Telegram(two=error)
    chat = WebChat(store, Hub(), TEST_TOKEN)
    await _wait(store, GUEST, "one", "two", "three")
    with chat.hub.collect(GUEST) as ops:
        await Adoption(chat).adopted(Bot(TEST_TOKEN, session=telegram), GUEST, TG)
    assert telegram.texts() == ["one", "two", "three"]
    assert await _left(store, GUEST) == []  # the failed one is not made again
    assert ops == [{"op": "moved"}]


async def test_a_call_that_comes_meanwhile_is_made_too(store: ChatStore) -> None:
    telegram = Telegram()
    telegram.then["one"] = lambda: _wait(store, GUEST, "late")
    await _wait(store, GUEST, "one")
    adoption = Adoption(WebChat(store, Hub(), TEST_TOKEN))
    await adoption.adopted(Bot(TEST_TOKEN, session=telegram), GUEST, TG)
    assert telegram.texts() == ["one", "late"]
    assert await _left(store, GUEST) == []


async def test_after_a_stop_the_rest_are_made_and_none_twice(
    store: ChatStore, sessionmaker: async_sessionmaker
) -> None:
    guest_id = await _moved_guest(sessionmaker)
    chat = WebChat(store, Hub(), TEST_TOKEN)
    await chat.send(guest_id, {"text": "с сайта"})
    await _wait(store, guest_id, "one", "two", "three")
    await _wait(store, GUEST, "not moved")  # this guest has not opened Telegram
    stopped = Telegram(two=asyncio.CancelledError())
    with pytest.raises(asyncio.CancelledError):
        await Adoption(chat).adopted(Bot(TEST_TOKEN, session=stopped), guest_id, TG)
    assert await _left(store, guest_id) == ["three"]

    telegram = Telegram()
    await Adoption(chat).resume(Bot(TEST_TOKEN, session=telegram), sessionmaker)
    assert [(c.chat_id, c.text) for c in telegram.calls] == [(TG, "three")]
    assert [m["body"]["text"] for m in await chat.history(TG)] == ["с сайта"]
    assert await _left(store, GUEST) == ["not moved"]


async def test_the_start_makes_what_a_stop_left(
    sessionmaker: async_sessionmaker, store: ChatStore, tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _wait(store, await _moved_guest(sessionmaker), "left")  # the site's own file
    telegram = Telegram()
    async with served(sessionmaker, tmp_path, monkeypatch, telegram, known=False):
        async with asyncio.timeout(5):
            while not telegram.texts():
                await asyncio.sleep(0.01)
    assert telegram.texts() == ["left"]

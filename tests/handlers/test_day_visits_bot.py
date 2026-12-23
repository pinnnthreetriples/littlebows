"""A person's own update in the bot is a visit of the day; what comes without their hand is not."""

from datetime import datetime
from typing import Any

import pytest
from aiogram import Bot
from aiogram.types import (
    CallbackQuery,
    Chat,
    ChatMemberBanned,
    ChatMemberMember,
    ChatMemberUpdated,
    Message,
    PreCheckoutQuery,
    RefundedPayment,
    SuccessfulPayment,
    TelegramObject,
    User,
)
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User as Account
from shop_bot.db.models.visits import DayVisit
from shop_bot.main import build_stars_dispatcher
from shop_bot.middlewares.context import _did
from shop_bot.repos.day_visits import DayVisitRepo
from shop_bot.services import day_visits
from tests.handlers.harness import USER_ID, Chatter, RecordingSession

NOW = datetime(2026, 12, 23)
ANYA = User(id=7, is_bot=False, first_name="Аня")
ROBOT = User(id=8, is_bot=True, first_name="Бот")
PRIVATE, GROUP = Chat(id=7, type="private"), Chat(id=-1, type="supergroup")
MONEY = {
    "currency": "XTR",
    "total_amount": 1,
    "invoice_payload": "p",
    "telegram_payment_charge_id": "c",
}


def message(sender: User | None = ANYA, chat: Chat = PRIVATE, **content: Any) -> Message:
    return Message(message_id=1, date=NOW, chat=chat, from_user=sender, **content)


PAID = SuccessfulPayment(**MONEY, provider_payment_charge_id="")
PRESS = CallbackQuery(id="q", from_user=ANYA, chat_instance="c", data="x")
CHECKOUT = PreCheckoutQuery(
    id="q", from_user=ANYA, currency="XTR", total_amount=1, invoice_payload="p"
)
BLOCK = ChatMemberUpdated(
    chat=PRIVATE,
    from_user=ANYA,
    date=NOW,
    old_chat_member=ChatMemberMember(user=ROBOT),
    new_chat_member=ChatMemberBanned(user=ROBOT, until_date=NOW),
)


@pytest.mark.parametrize(
    ("event", "sender", "person"),
    [
        (message(text="привет"), ANYA, 7),
        (message(successful_payment=PAID), ANYA, 7),
        (PRESS, ANYA, 7),
        (CHECKOUT, ANYA, 7),
        (message(refunded_payment=RefundedPayment(**MONEY)), ANYA, None),  # Telegram's notice
        (message(ROBOT, text="закреп"), ROBOT, None),  # the bot's own
        (message(chat=GROUP, text="привет"), ANYA, None),
        (message(None, Chat(id=-2, type="channel"), text="пост"), None, None),
        (BLOCK, ANYA, None),  # leaving is not coming
    ],
)
def test_whose_own_action_an_update_is(
    event: TelegramObject, sender: User | None, person: int | None
) -> None:
    assert _did(event, sender) == person


async def visits(maker: async_sessionmaker) -> list[tuple[int, str]]:
    await day_visits.drain()
    async with maker() as session:
        found = await session.execute(select(DayVisit.user_id, DayVisit.place))
        return [(user_id, place) for user_id, place in found]


async def test_a_new_person_who_only_looks_around_leaves_one_row(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await client.say("/start")
    await client.tap("🎬 Купить видео")
    await client.say("просто текст")
    assert await visits(sessionmaker) == [(USER_ID, "bot")]


async def test_a_banned_person_is_no_visitor(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        session.add(Account(id=USER_ID, first_name="Тест", banned=True))
        await session.commit()
    await client.say("/start")
    assert "Доступ закрыт" in client.text() and await visits(sessionmaker) == []


async def test_a_payment_in_the_stars_bot_is_a_visit_of_a_known_person_only(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    assert isinstance(bot.session, RecordingSession)
    payer = Chatter(build_stars_dispatcher(config, sessionmaker, bot), bot, bot.session, USER_ID)
    await payer.pre_checkout("inv-1", 80)
    assert await visits(sessionmaker) == []  # never started the shop bot
    async with sessionmaker() as session:
        session.add(Account(id=USER_ID, first_name="Тест"))
        await session.commit()
    await payer.pre_checkout("inv-1", 80)
    assert await visits(sessionmaker) == [(USER_ID, "bot")]


async def test_a_database_that_refuses_the_visit_does_not_spoil_the_answer(
    client: Chatter, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def locked(*_args: object) -> None:
        raise OperationalError("INSERT", {}, Exception("database is locked"))

    monkeypatch.setattr(DayVisitRepo, "add", locked)
    await client.say("/start")
    await client.tap("🎬 Купить видео")
    assert client.text() and await visits(sessionmaker) == []
    async with sessionmaker() as session:
        assert await session.get(Account, USER_ID) is not None  # what the update did stays

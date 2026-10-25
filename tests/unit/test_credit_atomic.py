"""Crediting is one conditional UPDATE in one transaction, not just an in-process lock."""

import pytest
from aiogram import Bot
from aiogram.methods import SendMessage
from aiogram.types import SuccessfulPayment
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import TopUp, User
from shop_bot.payments.credit import credit
from shop_bot.repos.uow import Uow
from shop_bot.services.notify import topup_credited
from shop_bot.services.stars_paid import PAID_REPLY, stars_paid
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession

CONFIG = Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}))


async def _seed(maker: async_sessionmaker, method: str = "cryptobot") -> int:
    async with maker() as session:
        session.add(User(id=77, balance_cents=0))
        await session.flush()
        topup = TopUp(user_id=77, method=method, amount_cents=1000, external_id="cb:9", stars=770)
        session.add(topup)
        await session.commit()
        return topup.id


async def _balance(maker: async_sessionmaker) -> int:
    async with maker() as session:
        user = await Uow(session).users.get(77)
        assert user is not None
        return user.balance_cents


async def test_stale_object_cannot_credit_a_second_time(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    topup_id = await _seed(sessionmaker)
    async with sessionmaker() as first, sessionmaker() as second:
        one, two = Uow(first), Uow(second)
        a, b = await one.topups.get(topup_id), await two.topups.get(topup_id)
        assert a is not None and b is not None
        assert (await credit(one, a)).result == "paid"

        async def no_refresh(_obj: object) -> None:  # b still believes the row is pending
            return None

        monkeypatch.setattr(two, "refresh", no_refresh)
        assert b.status == "pending"
        assert (await credit(two, b)).result == "duplicate"
    assert await _balance(sessionmaker) == 1000


async def test_stars_payment_is_saved_then_credited_with_its_charge_id(
    sessionmaker: async_sessionmaker,
) -> None:
    topup_id = await _seed(sessionmaker, "stars")
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    payment = SuccessfulPayment(
        currency="XTR",
        total_amount=770,
        invoice_payload=f"topup-{topup_id}",
        telegram_payment_charge_id="ch-1",
        provider_payment_charge_id="",
    )
    async with sessionmaker() as session:
        uow = Uow(session)
        commits = 0
        real = uow.commit

        async def counting() -> None:
            nonlocal commits
            commits += 1
            await real()

        uow.commit = counting  # type: ignore[method-assign]
        assert await stars_paid(uow, bot, CONFIG, payment, 77) == PAID_REPLY
        assert commits == 2  # the payment row first, then the credit with the charge id
        assert await stars_paid(uow, bot, CONFIG, payment, 77) == PAID_REPLY  # redelivery
        assert commits == 2
    async with sessionmaker() as session:
        topup = await Uow(session).topups.get(topup_id)
        assert topup is not None and topup.stars_charge_id == "ch-1" and topup.status == "paid"
    assert await _balance(sessionmaker) == 1000


async def test_admin_notification_names_method_topup_and_invoice(
    sessionmaker: async_sessionmaker,
) -> None:
    topup_id = await _seed(sessionmaker)
    session = RecordingSession()
    bot = Bot(TEST_TOKEN, session=session)
    async with sessionmaker() as db:
        uow = Uow(db)
        topup = await uow.topups.get(topup_id)
        assert topup is not None
        await topup_credited(bot, CONFIG, uow, topup)
    sent = [c.text for c in session.calls if isinstance(c, SendMessage) and c.chat_id == ADMIN_ID]
    assert len(sent) == 1
    assert "CryptoBot" in sent[0] and f"№{topup_id}" in sent[0] and "cb:9" in sent[0]

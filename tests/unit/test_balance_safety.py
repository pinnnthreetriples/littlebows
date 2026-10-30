"""Balances stay exact integers, and no payment is credited twice, even across processes."""

import asyncio
import contextlib

import pytest
import respx
from aiogram import Bot
from aiogram.types import SuccessfulPayment
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.payments import credit as credit_mod
from shop_bot.payments.credit import credit
from shop_bot.repos.uow import Uow
from shop_bot.repos.users import BALANCE_MAX, BalanceLimit
from shop_bot.services.stars_paid import stars_paid
from shop_bot.services.topup import new_topup
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, RecordingSession

STARS_TOKEN = "2:stars"  # noqa: S105 - fake test token
CB_CFG = Settings(bot_token=TEST_TOKEN, cryptobot_token=CB_TOKEN, cryptobot_api_base=CB_API)
STARS_CFG = Settings(
    bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}), stars_bot_token=STARS_TOKEN
)


async def _user(maker: async_sessionmaker) -> None:
    async with maker() as s:
        await Uow(s).users.touch(USER_ID, "u", "U", None)
        await s.commit()


async def _balance(maker: async_sessionmaker) -> int:
    async with maker() as s:
        user = await Uow(s).users.get(USER_ID)
        assert user is not None
        return user.balance_cents


async def test_huge_amounts_are_refused_and_balance_stays_integer(filedb) -> None:
    await _user(filedb)
    async with filedb() as s:
        uow = Uow(s)
        for amount in (10**19, BALANCE_MAX + 1):
            with pytest.raises(BalanceLimit):
                await uow.users.add_balance(USER_ID, amount, kind="admin", admin_id=ADMIN_ID)
        await uow.users.add_balance(USER_ID, BALANCE_MAX, kind="admin", admin_id=ADMIN_ID)
        await uow.commit()
        with pytest.raises(BalanceLimit):  # the sum would pass the limit
            await uow.users.add_balance(USER_ID, 1, kind="admin", admin_id=ADMIN_ID)
        await uow.rollback()
        kind = await s.scalar(select(func.typeof(User.balance_cents)).where(User.id == USER_ID))
    assert kind == "integer"
    assert await _balance(filedb) == BALANCE_MAX


@respx.mock
async def test_cryptobot_claim_alone_prevents_a_double_credit(
    filedb, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Without the in-process lock, as if two processes credited at once."""
    FakeCryptoBot("paid")
    monkeypatch.setattr(credit_mod, "_pay_lock", contextlib.nullcontext())
    await _user(filedb)
    async with filedb() as s:
        topup_id = (await new_topup(Uow(s), CB_CFG, USER_ID, 1_000, "cryptobot")).id
    async with filedb() as sa, filedb() as sb:
        ua, ub = Uow(sa), Uow(sb)
        ta, tb = await ua.topups.get(topup_id), await ub.topups.get(topup_id)
        assert ta is not None and tb is not None
        results = await asyncio.gather(credit(ua, ta), credit(ub, tb))
    assert sorted(r.result for r in results) == ["duplicate", "paid"]
    assert await _balance(filedb) == 1_000


async def test_same_stars_charge_delivered_twice_at_once_credits_once(filedb) -> None:
    shop = Bot(TEST_TOKEN, session=RecordingSession())
    stars = Bot(STARS_TOKEN, session=RecordingSession())
    await _user(filedb)
    async with filedb() as s:
        topup = await new_topup(Uow(s), STARS_CFG, USER_ID, 1_000, "stars", stars)
    payment = SuccessfulPayment(
        currency="XTR",
        total_amount=topup.stars or 0,
        invoice_payload=f"topup-{topup.id}",
        telegram_payment_charge_id="same",
        provider_payment_charge_id="",
    )
    async with filedb() as sa, filedb() as sb:
        await asyncio.gather(
            stars_paid(Uow(sa), shop, STARS_CFG, payment, USER_ID),
            stars_paid(Uow(sb), shop, STARS_CFG, payment, USER_ID),
        )
    assert await _balance(filedb) == 1_000

"""Shared pieces of the stars payment tests: a payment, an invoice, a balance."""

from aiogram import Bot
from aiogram.methods import SendMessage
from aiogram.types import SuccessfulPayment
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import StarsPayment, TopUp, User
from shop_bot.repos.uow import Uow
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession

CONFIG = Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}))
OWNER, PAYER = 77, 88


def payment(
    payload: str, charge: str, total: int = 770, currency: str = "XTR"
) -> SuccessfulPayment:
    return SuccessfulPayment(
        currency=currency,
        total_amount=total,
        invoice_payload=payload,
        telegram_payment_charge_id=charge,
        provider_payment_charge_id="",
    )


def recording_bot() -> Bot:
    return Bot(TEST_TOKEN, session=RecordingSession())


def sent(bot: Bot, chat_id: int) -> list[str]:
    assert isinstance(bot.session, RecordingSession)
    calls = bot.session.calls
    return [c.text for c in calls if isinstance(c, SendMessage) and c.chat_id == chat_id]


async def invoice(maker: async_sessionmaker, user_id: int = OWNER, status: str = "pending") -> int:
    """A $10 stars invoice for 770 stars; its owner exists."""
    async with maker() as session:
        uow = Uow(session)
        if await uow.users.get(user_id) is None:
            uow.add(User(id=user_id))
            await uow.flush()
        topup = TopUp(user_id=user_id, method="stars", amount_cents=1000, stars=770, status=status)
        await uow.topups.add(topup)
        topup.external_id = f"stars:{topup.id}"
        await uow.commit()
        return topup.id


async def balance(maker: async_sessionmaker, user_id: int) -> int:
    async with maker() as session:
        user = await Uow(session).users.get(user_id)
        return user.balance_cents if user is not None else 0


async def charged(maker: async_sessionmaker, charge: str) -> list[TopUp]:
    async with maker() as session:
        stmt = select(TopUp).where(TopUp.stars_charge_id == charge)
        return list((await session.scalars(stmt)).all())


async def saved(maker: async_sessionmaker, charge: str) -> StarsPayment | None:
    async with maker() as session:
        return await Uow(session).stars_payments.by_charge(charge)


async def topup_count(maker: async_sessionmaker) -> int:
    async with maker() as session:
        return int(await session.scalar(select(func.count()).select_from(TopUp)) or 0)

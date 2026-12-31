"""Shared pieces of the payment tests: an archive, an invoice, a payment, what was delivered."""

from datetime import UTC, datetime, timedelta

from aiogram import Bot
from aiogram.methods import SendMessage, SendRichMessage
from aiogram.types import SuccessfulPayment
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import Order, StarsPayment, User
from shop_bot.repos.uow import Uow
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession
from tests.handlers.harness_calls import as_plain
from tests.video_stock import stock

CONFIG = Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}))
OWNER, PAYER = 77, 88
LINKS = [f"https://mega.nz/file/v{n}#key" for n in range(1, 6)]


def payment(
    payload: str, charge: str, total: int = 160, currency: str = "XTR"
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
    return [
        as_plain(c).text
        for c in calls
        if isinstance(c, SendMessage | SendRichMessage) and c.chat_id == chat_id
    ]


async def archive(maker: async_sessionmaker, links: list[str] | None = None) -> None:
    async with maker() as session:
        uow = Uow(session)
        await stock(uow, LINKS if links is None else links)
        await uow.commit()


async def invoice(
    maker: async_sessionmaker,
    user_id: int = OWNER,
    status: str = "pending",
    method: str = "stars",
    count: int = 2,
    hours_ago: int = 0,
) -> int:
    """An invoice for `count` videos at 80 ⭐ / $1 each, issued `hours_ago` hours ago (it lives
    an hour); its owner exists."""
    created = datetime.now(UTC).replace(tzinfo=None) - timedelta(hours=hours_ago)
    async with maker() as session:
        uow = Uow(session)
        if await uow.users.get(user_id) is None:
            uow.add(User(id=user_id))
            await uow.flush()
        row = Invoice(
            user_id=user_id,
            kind="video",
            item=count,
            method=method,
            status=status,
            cents=100 * count,
            stars=80 * count,
            created_at=created,
            expires_at=created + timedelta(hours=1),
        )
        await uow.invoices.add(row)
        row.external_id = f"{'stars' if method == 'stars' else 'cb'}:{row.id}"
        row.pay_url = "https://pay.test/link"
        await uow.commit()
        return row.id


async def row(maker: async_sessionmaker, invoice_id: int) -> Invoice:
    async with maker() as session:
        found = await Uow(session).invoices.get(invoice_id)
        assert found is not None
        return found


async def orders(maker: async_sessionmaker, user_id: int) -> list[Order]:
    async with maker() as session:
        stmt = select(Order).where(Order.user_id == user_id).order_by(Order.id)
        return list((await session.scalars(stmt)).all())


async def saved(maker: async_sessionmaker, charge: str) -> StarsPayment | None:
    async with maker() as session:
        return await Uow(session).stars_payments.by_charge(charge)

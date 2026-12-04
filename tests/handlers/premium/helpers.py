"""Pieces of the premium screens tests: opening the premium branch, changing an offer, the media a
screen was sent with."""

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.premium import PremiumOffer, PremiumPurchase
from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter
from tests.unit.premium_shop import expire_holds, hold, invoice, pay

EMPTY = "Премиум-видео раскуплены. Ожидайте пополнения эксклюзива."
CHOOSER = "Выберите, какое видео вы хотите."
BUY = "💎 Купить"


async def open_premium(client: Chatter) -> None:
    """«🎬 Купить видео», then «Премиум видео»."""
    await client.say("/start")
    await client.tap("🎬 Купить видео")
    await client.press("Премиум видео")


async def edit_offer(maker: async_sessionmaker, offer_id: int, **values: Any) -> None:
    async with maker() as session:
        offer = await session.get(PremiumOffer, offer_id)
        assert offer is not None
        for field, value in values.items():
            setattr(offer, field, value)
        await session.commit()


async def offer_row(maker: async_sessionmaker, offer_id: int) -> PremiumOffer:
    async with maker() as session:
        offer = await Uow(session).premium.get(offer_id)
        assert offer is not None
        return offer


def last_call(client: Chatter) -> Any:
    """The last call that put a screen on the chat (a send or an edit)."""
    calls = [c for c in client.session.calls if type(c).__name__.startswith(("Send", "Edit"))]
    return calls[-1]


async def open_offers(admin: Chatter) -> None:
    """«⚙️ Админка», «🎬 Видео», «💎 Премиум»: the list of offers."""
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("💎 Премиум")


async def open_card(admin: Chatter, label: str) -> None:
    await open_offers(admin)
    await admin.press(label)


async def owed_copy(maker: async_sessionmaker, offer_id: int, loser: int, winner: int) -> int:
    """`loser` pays an invoice whose hold ended while `winner` bought the last copy: the payment
    of `loser` is owed back. The purchase id of the owed copy."""
    late = await invoice(maker, loser, offer_id, method="cryptobot", minutes=15, cents=250)
    assert await hold(maker, late) is None
    await expire_holds(maker)
    first = await invoice(maker, winner, offer_id)
    assert await hold(maker, first) is None
    assert await pay(maker, first) is not None
    assert await pay(maker, late) is not None
    async with maker() as session:
        stmt = select(PremiumPurchase.id).where(PremiumPurchase.status == "refund_due")
        return int((await session.scalars(stmt)).one())

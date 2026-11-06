"""Pieces shared by the tariff tests: a tariff on sale, what a user bought, the archive text."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.tariffs import FullAccessTariff, TariffPurchase
from shop_bot.repos.uow import Uow
from shop_bot.services.fulfil import deliver
from tests.handlers.harness import USER_ID

LINK = "https://mega.nz/folder/tariff1#key"
LINK_2 = "https://mega.nz/folder/tariff2#key"
STARS, CRYPTO = "⭐ Оплатить звёздами", "💲 Оплатить CryptoBot"
ENTER, FREE = "🏷 Ввести промокод", "🎁 Получить бесплатно"
OPEN = "💎 Полный доступ"


async def sell(maker: async_sessionmaker, number: int = 1, **changes: object) -> None:
    """Fills in one of the five seeded tariffs so that it is on sale; `changes` override."""
    values: dict[str, object] = {
        "url": LINK if number == 1 else LINK_2,
        "price_stars": 100,
        "price_cents": 500,
        "enabled": True,
        "description": "Всё включено",
    }
    async with maker() as session:
        tariff = await Uow(session).tariffs.get(number)
        assert tariff is not None
        for field, value in (values | changes).items():
            setattr(tariff, field, value)
        await session.commit()


async def know_user(maker: async_sessionmaker, user_id: int = USER_ID) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.users.touch(user_id, "tester", "Тест", None)
        await uow.commit()


async def purchases(maker: async_sessionmaker) -> list[TariffPurchase]:
    async with maker() as session:
        return list((await session.scalars(select(TariffPurchase))).all())


async def tariff(maker: async_sessionmaker, number: int = 1) -> FullAccessTariff:
    async with maker() as session:
        found = await Uow(session).tariffs.get(number)
        assert found is not None
        return found


async def invoices(maker: async_sessionmaker) -> list[Invoice]:
    async with maker() as session:
        return list((await session.scalars(select(Invoice).order_by(Invoice.id))).all())


async def buy(maker: async_sessionmaker, number: int = 1, user_id: int = USER_ID) -> None:
    """A paid invoice for a tariff, delivered through the common flow."""
    async with maker() as session:
        uow = Uow(session)
        invoice = Invoice(
            user_id=user_id,
            kind="full_access",
            item=number,
            method="stars",
            status="paid",
            cents=500,
            stars=100,
        )
        await uow.invoices.add(invoice)
        await uow.commit()
        assert await deliver(uow, invoice.id) is not None

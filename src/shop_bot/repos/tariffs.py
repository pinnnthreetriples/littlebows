from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.tariffs import FullAccessTariff, TariffPurchase
from shop_bot.repos.span import others


class TariffRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def all(self) -> list[FullAccessTariff]:
        stmt = select(FullAccessTariff).order_by(FullAccessTariff.position, FullAccessTariff.id)
        return list((await self.session.scalars(stmt)).all())

    async def get(self, tariff_id: int) -> FullAccessTariff | None:
        return await self.session.get(FullAccessTariff, tariff_id)

    async def add(self, name: str) -> FullAccessTariff:
        last = await self.session.scalar(select(func.max(FullAccessTariff.position)))
        tariff = FullAccessTariff(name=name, position=(last or 0) + 1)
        self.session.add(tariff)
        await self.session.flush()
        return tariff

    async def delete(self, tariff: FullAccessTariff) -> None:
        """The purchases stay (with the name and the link as they were) without their tariff."""
        stmt = update(TariffPurchase).where(TariffPurchase.tariff_id == tariff.id)
        await self.session.execute(stmt.values(tariff_id=None))
        await self.session.delete(tariff)
        await self.session.flush()

    async def move(self, tariff: FullAccessTariff, step: int) -> None:
        """One place up (-1) or down (+1); the list is renumbered, so equal positions heal."""
        tariffs = await self.all()
        index = tariffs.index(tariff)
        target = index + step
        if 0 <= target < len(tariffs):
            tariffs.insert(target, tariffs.pop(index))
        for position, item in enumerate(tariffs, start=1):
            item.position = position
        await self.session.flush()

    async def add_purchase(self, purchase: TariffPurchase) -> TariffPurchase:
        self.session.add(purchase)
        await self.session.flush()
        return purchase

    async def by_invoice(self, invoice_id: int) -> TariffPurchase | None:
        stmt = select(TariffPurchase).where(TariffPurchase.invoice_id == invoice_id)
        return await self.session.scalar(stmt)

    async def purchases_of(self, user_id: int) -> list[TariffPurchase]:
        """What the user bought, newest first."""
        stmt = (
            select(TariffPurchase)
            .where(TariffPurchase.user_id == user_id)
            .order_by(TariffPurchase.id.desc())
        )
        return list((await self.session.scalars(stmt)).all())

    async def bought(self, user_id: int, tariff_id: int) -> TariffPurchase | None:
        stmt = (
            select(TariffPurchase)
            .where(TariffPurchase.user_id == user_id, TariffPurchase.tariff_id == tariff_id)
            .order_by(TariffPurchase.id.desc())
            .limit(1)
        )
        return await self.session.scalar(stmt)

    async def purchases_for(
        self, tariff_id: int, limit: int, without: frozenset[int] = frozenset()
    ) -> list[TariffPurchase]:
        """The last purchases of the tariff; `without`: whose to leave out."""
        stmt = (
            select(TariffPurchase)
            .where(TariffPurchase.tariff_id == tariff_id, *others(TariffPurchase.user_id, without))
            .order_by(TariffPurchase.id.desc())
            .limit(limit)
        )
        return list((await self.session.scalars(stmt)).all())

    async def purchase_counts(self, without: frozenset[int] = frozenset()) -> dict[int, int]:
        """Per tariff id: the purchases `purchases_for` lists."""
        stmt = (
            select(TariffPurchase.tariff_id, func.count())
            .where(TariffPurchase.tariff_id.is_not(None), *others(TariffPurchase.user_id, without))
            .group_by(TariffPurchase.tariff_id)
        )
        rows = (await self.session.execute(stmt)).all()
        return {int(tid): int(n) for tid, n in rows if tid is not None}

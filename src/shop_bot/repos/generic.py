from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession


class GenericRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list(self, model: type, where: dict[str, Any], order: str | None) -> list[Any]:
        stmt = select(model)
        for name, value in where.items():
            column = getattr(model, name)
            stmt = stmt.where(column.is_(None) if value is None else column == value)
        id_column = getattr(model, "id")  # noqa: B009
        sort_keys = [getattr(model, order), id_column] if order else [id_column.desc()]
        stmt = stmt.order_by(*sort_keys)
        return list((await self.session.scalars(stmt)).all())

    async def get(self, model: type, item_id: int) -> Any:
        return await self.session.get(model, item_id)

    async def add(self, obj: Any) -> Any:
        self.session.add(obj)
        await self.session.flush()
        return obj

    async def delete(self, obj: Any) -> None:
        await self.session.delete(obj)
        await self.session.flush()

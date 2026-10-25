from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.catalog import Product, StockItem
from shop_bot.db.models.content import Button, Screen
from shop_bot.services import seed_data as data


async def seed(session: AsyncSession, demo: bool) -> None:
    await _seed_screens(session)
    if demo and not await session.scalar(select(func.count()).select_from(Product)):
        await _seed_demo_products(session)
    await session.commit()


async def _seed_screens(session: AsyncSession) -> None:
    existing = set((await session.scalars(select(Screen.key))).all())
    for key, spec in data.SCREENS.items():
        if key in existing:
            continue
        screen = Screen(key=key, title=spec["title"], text=spec["text"], entities=[])
        screen.buttons = [
            Button(row=r, pos=p, text=btn["text"], action=btn["action"], style=btn["style"])
            for r, row in enumerate(spec["rows"])
            for p, btn in enumerate(row)
        ]
        session.add(screen)
    await session.flush()


async def _seed_demo_products(session: AsyncSession) -> None:
    for n in range(1, data.DEMO_PRODUCTS + 1):
        auto = n % 2 == 1
        product = Product(
            name=f"Товар {n}",
            description=f"Товар {n}. Описание, которое заполняется в админке.",
            entities=[],
            price_cents=100 * n,
            delivery="auto" if auto else "manual",
            sort=n,
        )
        session.add(product)
        await session.flush()
        if auto:
            session.add_all(
                StockItem(product_id=product.id, content=f"DEMO-{n}-{k}") for k in range(1, 4)
            )

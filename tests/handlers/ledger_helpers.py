from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import BalanceOp, Order, TopUp, User
from tests.handlers.harness import USER_ID, Chatter


async def seed_ops(
    maker: async_sessionmaker, ops: list[BalanceOp], balance: int | None = None
) -> None:
    """Writes journal rows directly (with chosen times); the balance defaults to their sum."""
    async with maker() as session:
        user = await session.get(User, USER_ID)
        assert user is not None
        user.balance_cents = sum(o.delta_cents for o in ops) if balance is None else balance
        session.add(TopUp(id=12, user_id=USER_ID, method="cryptobot", amount_cents=500))
        session.add(
            Order(id=7, user_id=USER_ID, product_name="P", price_cents=300, total_cents=300)
        )
        await session.flush()
        session.add_all(ops)
        await session.commit()


def op(delta: int, after: int, kind: str, when: datetime, **refs: object) -> BalanceOp:
    return BalanceOp(
        user_id=USER_ID,
        delta_cents=delta,
        balance_after_cents=after,
        kind=kind,
        created_at=when,
        **refs,
    )


def many(count: int) -> list[BalanceOp]:
    return [
        op(100, 100 * (n + 1), "other", datetime(2026, 10, 25, 9, n), note=f"n{n + 1}")
        for n in range(count)
    ]


async def stored(maker: async_sessionmaker) -> list[BalanceOp]:
    async with maker() as session:
        stmt = select(BalanceOp).where(BalanceOp.user_id == USER_ID).order_by(BalanceOp.id)
        return list((await session.scalars(stmt)).all())


def last_sent(chatter: Chatter) -> str:
    sent = [c.text or "" for c in chatter.session.calls if type(c).__name__ == "SendMessage"]
    return sent[-1]


async def open_client_card(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("👥 Пользователи")
    await admin.press("🔎 Найти по ID или @тегу")
    await admin.say("@tester")

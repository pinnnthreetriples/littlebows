from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import BalanceOp, OpKind, User


class InsufficientFunds(Exception):
    """A debit larger than the balance; nothing was changed."""


class UserRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, user_id: int) -> User | None:
        return await self.session.get(User, user_id)

    async def touch(
        self, user_id: int, username: str | None, first_name: str, source: str | None
    ) -> tuple[User, bool]:
        user = await self.session.get(User, user_id)
        if user is None:
            user = User(id=user_id, username=username, first_name=first_name, source=source)
            self.session.add(user)
            await self.session.flush()
            return user, True
        user.username = username
        user.first_name = first_name
        user.blocked = False
        return user, False

    async def find(self, query: str) -> User | None:
        query = query.strip().removeprefix("@")
        if query.isdigit():
            return await self.session.get(User, int(query))
        stmt = select(User).where(func.lower(User.username) == query.lower())
        return await self.session.scalar(stmt)

    async def add_balance(
        self,
        user_id: int,
        amount: int,
        *,
        kind: OpKind,
        topup_id: int | None = None,
        order_id: int | None = None,
        admin_id: int | None = None,
        note: str | None = None,
    ) -> BalanceOp | None:
        """The only way to move a balance: credit (amount > 0) or debit (amount < 0) and record
        the movement in the same transaction; the caller commits. A debit beyond the balance
        raises InsufficientFunds and changes nothing. Returns None when nothing was recorded:
        a zero amount or an unknown user. `kind="referral"` also counts a credit as earned."""
        earned = amount if kind == "referral" and amount > 0 else 0
        refs = {"topup_id": topup_id, "order_id": order_id, "admin_id": admin_id, "note": note}
        return await self._move(user_id, amount, kind, refs, earned)

    async def take_back_referral(self, user_id: int, amount: int, *, order_id: int) -> None:
        """Undo a referral bonus; neither the balance nor the earnings go below zero."""
        # A no-op write takes SQLite's write lock and reads the row, so the clamp below is exact.
        locked = update(User).where(User.id == user_id).values(id=User.id)
        row = (
            await self.session.execute(locked.returning(User.balance_cents, User.ref_earned_cents))
        ).first()
        if row is None:
            return
        balance, earned = row
        refs = {"order_id": order_id}
        await self._move(user_id, -min(balance, amount), "referral", refs, -min(earned, amount))

    async def _move(
        self, user_id: int, delta: int, kind: OpKind, refs: dict[str, Any], earned: int
    ) -> BalanceOp | None:
        if delta == 0 and earned == 0:
            return None
        values = {"balance_cents": User.balance_cents + delta}
        if earned:
            values["ref_earned_cents"] = User.ref_earned_cents + earned
        stmt = update(User).where(User.id == user_id, User.balance_cents + delta >= 0)
        after = await self.session.scalar(stmt.values(**values).returning(User.balance_cents))
        if after is None:
            if await self.session.scalar(select(User.id).where(User.id == user_id)) is None:
                return None
            raise InsufficientFunds
        if delta == 0:
            return None
        op = BalanceOp(
            user_id=user_id, delta_cents=delta, balance_after_cents=after, kind=kind, **refs
        )
        self.session.add(op)
        await self.session.flush()
        return op

    async def referrals_count(self, user_id: int) -> int:
        stmt = select(func.count()).where(User.referrer_id == user_id)
        return int(await self.session.scalar(stmt) or 0)

    async def newest(self, limit: int, offset: int) -> list[User]:
        stmt = select(User).order_by(User.created_at.desc(), User.id.desc())
        return list((await self.session.scalars(stmt.limit(limit).offset(offset))).all())

    async def audience(self) -> list[int]:
        stmt = select(User.id).where(User.blocked.is_(False))
        return list((await self.session.scalars(stmt)).all())

    async def mark_blocked(self, user_ids: list[int]) -> None:
        if user_ids:
            await self.session.execute(
                update(User).where(User.id.in_(user_ids)).values(blocked=True)
            )

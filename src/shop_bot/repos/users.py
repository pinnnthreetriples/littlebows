from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import BalanceOp, OpKind, User

# No balance and no single movement goes beyond $10 billion: far above any real sum, far below
# SQLite's 64-bit integers, so `balance + delta` can never overflow into a REAL.
BALANCE_MAX = 10**12


class InsufficientFunds(Exception):
    """A debit larger than the balance; nothing was changed."""


class BalanceLimit(Exception):
    """An amount or a resulting balance beyond BALANCE_MAX; nothing was changed."""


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
        raises InsufficientFunds, an amount or balance beyond BALANCE_MAX raises BalanceLimit;
        neither changes anything. Returns None when nothing was recorded: a zero amount or an
        unknown user. `kind="referral"` also counts a credit as earned. A credit first pays off
        the user's debt, recorded as its own "debt" movement."""
        earned = amount if kind == "referral" and amount > 0 else 0
        refs = {"topup_id": topup_id, "order_id": order_id, "admin_id": admin_id, "note": note}
        op = await self._move(user_id, amount, kind, refs, earned)
        if op is not None and amount > 0:
            await self._pay_debt(user_id)
        return op

    async def take_back(
        self, user_id: int, amount: int, *, kind: OpKind, refs: dict[str, Any], earned: bool = False
    ) -> int:
        """Debits `amount`, never below zero: the part the balance cannot cover becomes a debt.
        Returns that debt. With `earned`, the referral earnings drop as well (not below zero)."""
        # A no-op write takes SQLite's write lock and reads the row, so the clamp below is exact.
        locked = update(User).where(User.id == user_id).values(id=User.id)
        row = (
            await self.session.execute(locked.returning(User.balance_cents, User.ref_earned_cents))
        ).first()
        if row is None or amount <= 0:
            return 0
        balance, earned_now = row
        taken = min(balance, amount)
        await self._move(user_id, -taken, kind, refs, -min(earned_now, amount) if earned else 0)
        debt = amount - taken
        if debt:
            await self.session.execute(
                update(User).where(User.id == user_id).values(debt_cents=User.debt_cents + debt)
            )
        return debt

    async def take_back_referral(self, user_id: int, amount: int, *, order_id: int) -> int:
        """Undo a referral bonus; what the balance lacks stays owed. Returns that debt."""
        refs = {"order_id": order_id}
        return await self.take_back(user_id, amount, kind="referral", refs=refs, earned=True)

    async def _pay_debt(self, user_id: int) -> None:
        # Runs right after a credit's UPDATE, so this transaction already holds the write lock.
        row = (
            await self.session.execute(
                select(User.balance_cents, User.debt_cents).where(User.id == user_id)
            )
        ).first()
        if row is None or row[1] <= 0 or row[0] <= 0:
            return
        paid = min(row[0], row[1])
        await self.session.execute(
            update(User).where(User.id == user_id).values(debt_cents=User.debt_cents - paid)
        )
        await self._move(user_id, -paid, "debt", {"note": None}, 0)

    async def _move(
        self, user_id: int, delta: int, kind: OpKind, refs: dict[str, Any], earned: int
    ) -> BalanceOp | None:
        if delta == 0 and earned == 0:
            return None
        if abs(delta) > BALANCE_MAX:
            raise BalanceLimit
        values = {"balance_cents": User.balance_cents + delta}
        if earned:
            values["ref_earned_cents"] = User.ref_earned_cents + earned
        new_balance = User.balance_cents + delta
        stmt = update(User).where(User.id == user_id, new_balance >= 0, new_balance <= BALANCE_MAX)
        after = await self.session.scalar(stmt.values(**values).returning(User.balance_cents))
        if after is None:
            current = await self.session.scalar(
                select(User.balance_cents).where(User.id == user_id)
            )
            if current is None:
                return None
            raise BalanceLimit if delta > 0 else InsufficientFunds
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

    async def audience_langs(self) -> list[tuple[int, str | None]]:
        """Who a broadcast reaches, with the language each one chose (None: not chosen)."""
        stmt = select(User.id, User.lang).where(User.blocked.is_(False))
        return [(row.id, row.lang) for row in (await self.session.execute(stmt)).all()]

    async def mark_blocked(self, user_ids: list[int]) -> None:
        if user_ids:
            await self.session.execute(
                update(User).where(User.id.in_(user_ids)).values(blocked=True)
            )

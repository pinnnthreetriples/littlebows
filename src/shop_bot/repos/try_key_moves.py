from sqlalchemy import case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.room import BONUS, BOUGHT, KEY, TryKeyMove
from shop_bot.db.models.shop import User

BALANCES = {KEY: User.game_keys, BOUGHT: User.game_tries, BONUS: User.bonus_tries}


class TryKeyMoveRepo:
    """The ledger of the players' keys and tries (`TryKeyMove`)."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def write(
        self, user_id: int, what: str, amount: int, kind: str, ref: int | None = None
    ) -> TryKeyMove:
        """The row of a balance change just made: for the doors that change one (WalletRepo and
        UserRepo) and the merge of a guest, in the transaction of the change."""
        move = TryKeyMove(user_id=user_id, what=what, amount=amount, kind=kind, ref=ref)
        self.session.add(move)
        await self.session.flush()
        return move

    async def count(self, user_id: int) -> int:
        stmt = select(func.count()).select_from(TryKeyMove).where(TryKeyMove.user_id == user_id)
        return int(await self.session.scalar(stmt) or 0)

    async def page(self, user_id: int, limit: int, offset: int) -> list[TryKeyMove]:
        """The player's moves, newest first."""
        stmt = select(TryKeyMove).where(TryKeyMove.user_id == user_id)
        stmt = stmt.order_by(TryKeyMove.id.desc()).limit(limit).offset(offset)
        return list(await self.session.scalars(stmt))

    async def off_ledger(self) -> list[tuple[int, str, int, int]]:
        """The balances that are not the sum of their moves: (user id, what, balance, sum)."""
        sums = [
            func.sum(case((TryKeyMove.what == what, TryKeyMove.amount), else_=0)).label(what)
            for what in BALANCES
        ]
        moves = select(TryKeyMove.user_id, *sums).group_by(TryKeyMove.user_id).subquery()
        totals = {what: func.coalesce(moves.c[what], 0) for what in BALANCES}
        stmt = (
            select(User.id, *BALANCES.values(), *totals.values())
            .outerjoin(moves, moves.c.user_id == User.id)
            .where(or_(*(BALANCES[what] != totals[what] for what in BALANCES)))
            .order_by(User.id)
        )
        found = []
        for user_id, *numbers in (await self.session.execute(stmt)).all():
            balances, sums_now = numbers[: len(BALANCES)], numbers[len(BALANCES) :]
            for what, balance, moved in zip(BALANCES, balances, sums_now, strict=True):
                if balance != moved:
                    found.append((user_id, what, balance, int(moved)))
        return found

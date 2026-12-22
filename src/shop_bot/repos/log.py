"""One line of the shop's log (db/models/shop_log.py), written with the change it tells of."""

from contextvars import ContextVar

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePrize, GameTier
from shop_bot.db.models.shop_log import ShopLog

# The admin whose request is served now (middlewares/context.py, webapp/middleware.py); None: a
# player's own doing, or a background job's.
ADMIN: ContextVar[int | None] = ContextVar("acting_admin", default=None)


def note(
    session: AsyncSession,
    kind: str,
    user_id: int | None = None,
    value: int | None = None,
    data: dict[str, object] | None = None,
) -> None:
    """`user_id`: whom it is about. The caller commits."""
    line = ShopLog(kind=kind, user_id=user_id, admin_id=ADMIN.get(), value=value, data=data or {})
    session.add(line)


def note_new(session: AsyncSession, prize: GamePrize) -> None:
    given = ("videos_count", "tries_count", "discount_pct", "weight")
    data = {name: getattr(prize, name) for name in given}
    note(session, "prize", data=data | {"id": prize.id, "new": True})


async def write_logged(
    session: AsyncSession,
    row: type[GameTier | GamePrize],
    key: int,
    fields: tuple[str, ...],
    asked: dict[str, object],
) -> None:
    """Writes those of `asked` that are in `fields` to the row `key`, and tells of it."""
    values = {k: v for k, v in asked.items() if k in fields}
    if values:
        await session.execute(update(row).where(row.id == key).values(**values))
        told = {k: v for k, v in values.items() if k != "titles"}
        note(session, "tier" if row is GameTier else "prize", data={"id": key} | told)

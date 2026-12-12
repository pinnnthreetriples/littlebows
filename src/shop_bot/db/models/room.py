from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

MOVE_KINDS = ("topup", "spin", "win")


class RoomSpin(Base):
    """One spin of the secret room's star wheel (services/games/room.py). `request_id` makes a
    retried request return the same spin; `prize_id` is the sector of the room's fixed table."""

    __tablename__ = "room_spins"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    request_id: Mapped[str] = mapped_column(String(64), unique=True)
    prize_id: Mapped[int] = mapped_column(Integer)
    stars: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class StarMove(Base):
    """The ledger of `users.game_stars`: every change of the balance has exactly one row, written
    in the same transaction. `kind`: «topup» (bought with Telegram Stars; ref = the invoice),
    «spin» (paid for a play, negative; ref = the play), «win» (won on the room's wheel; ref = the
    room spin)."""

    __tablename__ = "star_moves"
    __table_args__ = (Index("ix_star_moves_user_id_id", "user_id", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    amount: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String(8))
    ref: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

MOVE_KINDS = ("topup", "spin", "win", "chests")


class RoomSpin(Base):
    """One spin of the secret room's star wheel (services/games/room.py). `request_id` makes a
    retried request return the same spin; `prize_id` is the sector (`room_sectors.id`) it stopped
    on and `stars` what it paid then: an edit of the wheel later does not change a spin made."""

    __tablename__ = "room_spins"
    __table_args__ = (Index("ix_room_spins_created", "created_at"),)  # the winners' feed's window

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    request_id: Mapped[str] = mapped_column(String(64), unique=True)
    prize_id: Mapped[int] = mapped_column(Integer)
    stars: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class RoomSector(Base):
    """A sector of the secret room's star wheel. The wheel has 4 to 12 of them; `id` is the
    sector's place on the wheel (1..N, no gaps). The owner edits `stars` (0: «пусто»), `weight` (the chance is weight / sum of weights)."""

    __tablename__ = "room_sectors"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    stars: Mapped[int] = mapped_column(Integer)
    weight: Mapped[int] = mapped_column(Integer)


class StarMove(Base):
    """The ledger of `users.game_stars`: every change of the balance has exactly one row, written
    in the same transaction. `kind`: «topup» (bought with Telegram Stars; ref = the invoice),
    «spin» (paid for a play, negative; ref = the play), «win» (won on the room's wheel; ref = the
    room spin), «chests» (the newbie's «open all», negative; ref = the play, games/chests.py)."""

    __tablename__ = "star_moves"
    __table_args__ = (Index("ix_star_moves_user_id_id", "user_id", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    amount: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String(8))
    ref: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

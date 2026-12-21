"""The progressive jackpot of the paid plays (services/games/jackpot.py).

`jackpots` has one row (id 1): `pool` is what the next winner takes (the number the players see),
`reserve` is put aside from the same fees to start the pool after a win, `seeded` is what the
owner put in from his own pocket, all of it so far. pool + reserve = seeded + the fees − the wins,
so neither goes below zero. `jackpot_hits` keeps every win."""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

ROW = 1


class Jackpot(Base):
    __tablename__ = "jackpots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    pool: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    reserve: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    seeded: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class JackpotHit(Base):
    __tablename__ = "jackpot_hits"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    play_id: Mapped[int | None] = mapped_column(Integer)  # the play that won it
    amount: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), index=True)

"""«Барабаны» (the game of kind `reels`, services/games/reels/): its own prizes and its spins.

The other games draw from one shared pool (`game_prizes`); this one never does, and nothing of the
pool's editor, limits or weekly correction reads these tables."""

from datetime import datetime

from sqlalchemy import JSON, BigInteger, DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

KIND = "reels"  # its row of `games`


class ReelPrize(Base):
    """One prize and the line of symbols that shows it. `kind` names who gives it (reels/givers.py)
    and `amount` how much: stars, videos, tries, a percent; «empty» is no win, with no symbol.
    `symbol` stands `length` (3 or 4) in a row, in `rows` (1 or 2) rows of the 4×4 field.
    `weight` draws it for the day's free try and won ones, `paid_weight` for a bought one (0:
    never)."""

    __tablename__ = "reel_prizes"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(16))
    amount: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    symbol: Mapped[str | None] = mapped_column(String(16), default=None)
    length: Mapped[int] = mapped_column(Integer, default=3, server_default="3")
    rows: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    weight: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    paid_weight: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class ReelSpin(Base):
    """What a play of «Барабаны» drew. The play itself (the try spent, the videos, the tries, the
    discount) is a `game_plays` row like any game's, so the decks, the chests, the history and the
    wagering know it. Here is what only this game has: the prize as it was then (`kind`, `amount`;
    an edit of the prize later changes no spin made) and the `grid` shown: 4 rows of 4 symbols."""

    __tablename__ = "reel_spins"
    __table_args__ = (Index("ix_reel_spins_created", "created_at"),)

    play_id: Mapped[int] = mapped_column(
        ForeignKey("game_plays.id", ondelete="CASCADE"), primary_key=True, autoincrement=False
    )
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    prize_id: Mapped[int | None] = mapped_column(Integer)  # may be deleted since
    kind: Mapped[str] = mapped_column(String(16))
    amount: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # The game stars the player really paid for this spin: 0 for a free or won try, and for a bought
    # one that was itself won. What the big prizes may be paid from (reels/fund.py).
    cost: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Its videos nobody chose about in time: neither the player's nor sold (games/deck.py).
    burned: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    grid: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

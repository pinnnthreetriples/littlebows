"""What the owner needs to know of a play besides the play itself: the odds and prices it was made
with, what it cost, what became of it. Written by services/games/journal.py next to the play, so
an edit of the prizes later never changes what an old play says. Nothing here is shown to players."""

from datetime import datetime

from sqlalchemy import JSON, BigInteger, Boolean, DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class GameConfig(Base):
    """The owner's numbers of a game as they were: one row for every different set of them.
    `digest` is the hash of `kind` and `data`, so the same numbers are always the same row."""

    __tablename__ = "game_configs"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(8))  # «pool» (the wheel and «Сапёр») or «room»
    digest: Mapped[str] = mapped_column(String(64), unique=True)
    data: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class PlayStat(Base):
    """One play of the wheel or «Сапёр»."""

    __tablename__ = "play_stats"

    play_id: Mapped[int] = mapped_column(
        ForeignKey("game_plays.id", ondelete="CASCADE"), primary_key=True, autoincrement=False
    )
    config_id: Mapped[int] = mapped_column(ForeignKey("game_configs.id"), index=True)
    # {prize id: weight} of this very draw, after the hidden limits, the scenario, the correction
    weights: Mapped[dict] = mapped_column(JSON)
    # The stars paid for the play: from the wallet or in a pack; 0 for a free or won try.
    cost: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    admin: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    # The choice about the won videos: when it was made, and whether time ran out instead.
    chosen_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)
    late: Mapped[bool | None] = mapped_column(Boolean, default=None)
    # «Сапёр»: the hats opened, in order («481»), as the page told; None: it never did.
    hats: Mapped[str | None] = mapped_column(String(9), default=None)


class RoomStat(Base):
    """One spin of the secret room's wheel."""

    __tablename__ = "room_stats"

    spin_id: Mapped[int] = mapped_column(
        ForeignKey("room_spins.id", ondelete="CASCADE"), primary_key=True, autoincrement=False
    )
    config_id: Mapped[int] = mapped_column(ForeignKey("game_configs.id"), index=True)
    limited: Mapped[bool] = mapped_column(Boolean, default=False)  # the big sectors were closed
    admin: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")


class GameKey(Base):
    """A key of the room: the play whose video was sold for it (None: a gift of the daily streak)
    and the spin that spent it. Keys given before this table have no row, and their spins no
    origin."""

    __tablename__ = "game_keys"
    __table_args__ = (Index("ix_game_keys_user_spin", "user_id", "spin_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    play_id: Mapped[int | None] = mapped_column(Integer, index=True)
    spin_id: Mapped[int | None] = mapped_column(Integer, default=None, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class GameRefusal(Base):
    """A play that was asked for and not made: `reason` is the word the page got."""

    __tablename__ = "game_refusals"
    __table_args__ = (Index("ix_game_refusals_created", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    game: Mapped[str] = mapped_column(String(8))
    reason: Mapped[str] = mapped_column(String(16))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class GameEvent(Base):
    """What the page told of the player's way through the games (webapp/events.py, its list of
    events and words only). Kept for `KEPT` days (repos/play_stats.py)."""

    __tablename__ = "game_events"
    __table_args__ = (Index("ix_game_events_created", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(24))
    props: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime)

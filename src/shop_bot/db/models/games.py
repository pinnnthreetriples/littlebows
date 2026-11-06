from datetime import datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class Game(Base):
    """One of the games ("wheel", "dice", "mines"); every play gives a product from the shop."""

    __tablename__ = "games"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(8), unique=True)
    title: Mapped[str] = mapped_column(String(64))
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    sort: Mapped[int] = mapped_column(Integer, default=0)
    # The prize of the one free attempt every user has per game.
    free_product_id: Mapped[int | None] = mapped_column(
        ForeignKey("products.id", ondelete="SET NULL")
    )


class GameTier(Base):
    """A stake level of a game with its own prize pool."""

    __tablename__ = "game_tiers"

    id: Mapped[int] = mapped_column(primary_key=True)
    game_id: Mapped[int] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"))
    level: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(32))
    price_cents: Mapped[int] = mapped_column(Integer)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)


class GamePrize(Base):
    __tablename__ = "game_prizes"

    id: Mapped[int] = mapped_column(primary_key=True)
    tier_id: Mapped[int] = mapped_column(ForeignKey("game_tiers.id", ondelete="CASCADE"))
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"))
    weight: Mapped[int] = mapped_column(Integer, default=1)


class GamePlay(Base):
    """One play. `request_id` makes a retried request return the same play; the partial unique
    index lets a user have only one free play per game."""

    __tablename__ = "game_plays"
    __table_args__ = (
        Index(
            "uq_game_plays_free",
            "user_id",
            "game_id",
            unique=True,
            sqlite_where=text("free = 1"),
            postgresql_where=text("free = 1"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    game_id: Mapped[int] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"))
    tier_id: Mapped[int | None] = mapped_column(ForeignKey("game_tiers.id", ondelete="SET NULL"))
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"))
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"))
    price_cents: Mapped[int] = mapped_column(Integer)  # the stake paid
    free: Mapped[bool] = mapped_column(Boolean)
    request_id: Mapped[str] = mapped_column(String(64), unique=True)
    result: Mapped[dict] = mapped_column(JSON, default=dict)  # animation parameters
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

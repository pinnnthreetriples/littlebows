from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class GameGift(Base):
    """A gift for the stars spent in the games that the player took (services/games/gifts.py).
    `kind`: «super» (videos; `order_id` is their order) or «full» (the archive's link, a row of
    `tariff_purchases`). The key makes each gift once per player; `spent` is the counter then."""

    __tablename__ = "game_gifts"

    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    kind: Mapped[str] = mapped_column(String(8), primary_key=True)
    spent: Mapped[int] = mapped_column(Integer)
    order_id: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

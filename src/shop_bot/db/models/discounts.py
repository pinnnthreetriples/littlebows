"""The personal discount (services/personal_discount.py): one per person for the account's whole
life, whatever gave it (`reason`: the scenario's offer now, the timed notifications later).

The money side is a personal promo code (`promo_id`, db/models/shop.py PromoCode): its percent,
the goods it works for, its end and the paid purchase that uses it up. This row only says that
the person has had their discount, so it is never given twice; it stays after the code is used
or has expired.

A discount won in a game (services/game_discount.py) is a personal promo code too, but it is no
«personal discount»: a player wins as many as the wheel gives, and none of them takes the
newbie's offer away. `WonDiscount` tells those codes apart and keeps what the play gave."""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class PersonalDiscount(Base):
    __tablename__ = "personal_discounts"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), unique=True
    )
    promo_id: Mapped[int | None] = mapped_column(
        ForeignKey("promo_codes.id", ondelete="SET NULL"), index=True
    )
    reason: Mapped[str] = mapped_column(String(16))
    granted_at: Mapped[datetime] = mapped_column(DateTime)  # UTC


class WonDiscount(Base):
    """A discount a play gave: `percent` off one purchase of regular videos, through the personal
    promo code `promo_id` (its end and its use are the code's). One per play."""

    __tablename__ = "won_discounts"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    promo_id: Mapped[int | None] = mapped_column(
        ForeignKey("promo_codes.id", ondelete="SET NULL"), index=True
    )
    play_id: Mapped[int | None] = mapped_column(
        ForeignKey("game_plays.id", ondelete="SET NULL"), unique=True
    )
    game_id: Mapped[int | None] = mapped_column(ForeignKey("games.id", ondelete="SET NULL"))
    percent: Mapped[int] = mapped_column(Integer)
    won_at: Mapped[datetime] = mapped_column(DateTime)  # UTC

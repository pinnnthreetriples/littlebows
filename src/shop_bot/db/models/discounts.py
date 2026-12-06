"""The personal discount (services/personal_discount.py): one per person for the account's whole
life, whatever gave it (`reason`: the scenario's offer now, the timed notifications later).

The money side is a personal promo code (`promo_id`, db/models/shop.py PromoCode): its percent,
the goods it works for, its end and the paid purchase that uses it up. This row only says that
the person has had their discount, so it is never given twice; it stays after the code is used
or has expired."""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, String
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

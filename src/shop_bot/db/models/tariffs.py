from datetime import datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class FullAccessTariff(Base):
    """A tariff of «💎 Полный доступ»: one archive link, sold for a price in Stars and in dollars.

    `name` and `description` are Russian; `names` and `texts` hold the other languages (see
    services/tariff_texts.py). A tariff is shown to buyers only when it is `enabled` and has a
    link and both prices (services/tariffs.py `for_sale`)."""

    __tablename__ = "full_access_tariffs"

    id: Mapped[int] = mapped_column(primary_key=True)
    position: Mapped[int] = mapped_column(Integer, default=0)
    name: Mapped[str] = mapped_column(String(64))
    # {"de": "Name"} or {"de": {"text", "manual", "src"}}: like a button's translated label.
    names: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")
    description: Mapped[str] = mapped_column(Text, default="")
    entities: Mapped[list[dict]] = mapped_column(JSON, default=list, server_default="[]")
    # {"de": {"text", "entities", "src"}}: like a screen's translated text.
    texts: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")
    url: Mapped[str | None] = mapped_column(String(512))
    price_stars: Mapped[int] = mapped_column(Integer, default=0)
    price_cents: Mapped[int] = mapped_column(Integer, default=0)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class TariffPurchase(Base):
    """A paid tariff: what the buyer got (the name and the link as they were) and what it cost.
    It outlives the tariff, so the buyer keeps the link in the archive after a tariff is deleted."""

    __tablename__ = "tariff_purchases"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    tariff_id: Mapped[int | None] = mapped_column(
        ForeignKey("full_access_tariffs.id", ondelete="SET NULL"), index=True
    )
    tariff_name: Mapped[str] = mapped_column(String(64))
    url: Mapped[str] = mapped_column(String(512))
    method: Mapped[str] = mapped_column(
        String(16)
    )  # "stars", "cryptobot", "promo" or "gift" (free)
    cents: Mapped[int] = mapped_column(Integer)
    stars: Mapped[int] = mapped_column(Integer)
    promo_code: Mapped[str | None] = mapped_column(String(32))
    # Unique: one invoice buys one tariff once (NULLs do not collide).
    invoice_id: Mapped[int | None] = mapped_column(
        ForeignKey("invoices.id", ondelete="SET NULL"), unique=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

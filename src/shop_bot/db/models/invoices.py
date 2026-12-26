from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

# The methods paid at a crypto provider (payments/provider.py) and polled for payment.
CRYPTO_METHODS = ("cryptobot",)


class Invoice(Base):
    """One direct payment for one priced item (a "payable": videos now, tariffs and game tries
    later): `kind` says what it is, `item` which one (a count, a tariff id).

    status: "pending" (waiting for the money), "paid" (the money is in, the goods are not given
    yet: the background job keeps trying), "delivering" (videos reserved, sends pending),
    "delivered" (given), "expired" /
    "cancelled" (closed unpaid; a CryptoBot invoice stays "cancelled" until the provider has
    deleted it, and money that still arrives is honoured), "refunded" (Telegram took
    the stars back before the goods were given), "failed" (the provider refused to make a link)."""

    __tablename__ = "invoices"
    __table_args__ = (
        Index("ix_invoices_user_id_status", "user_id", "status"),
        Index("ix_invoices_status_method", "status", "method"),
        Index("ix_invoices_created", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(16))
    item: Mapped[int] = mapped_column(Integer, default=0)
    method: Mapped[str] = mapped_column(String(16))  # "stars", "cryptobot" or "promo"
    status: Mapped[str] = mapped_column(String(16), default="pending")
    # What this invoice asks, after the discount: dollars (CryptoBot) and Stars (Telegram).
    cents: Mapped[int] = mapped_column(Integer)
    stars: Mapped[int] = mapped_column(Integer)
    discount_pct: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    promo_code: Mapped[str | None] = mapped_column(String(32))
    external_id: Mapped[str | None] = mapped_column(String(128), unique=True)
    pay_url: Mapped[str | None] = mapped_column(String(512))
    # Unique: one stars payment settles exactly one invoice (NULLs do not collide).
    stars_charge_id: Mapped[str | None] = mapped_column(String(128), unique=True)
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    # UTC end of the invoice's life, fixed when it is issued.
    expires_at: Mapped[datetime | None] = mapped_column(DateTime)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime)
    # Set once the buyer's message with the goods went out: a lost one is sent again.
    notified_at: Mapped[datetime | None] = mapped_column(DateTime)
    # The screen it was asked for from (services/places.py); None: unknown, or an older invoice.
    place: Mapped[str | None] = mapped_column(String(16), default=None)

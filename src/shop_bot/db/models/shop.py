from datetime import datetime

from sqlalchemy import (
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


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    username: Mapped[str | None] = mapped_column(String(64))
    first_name: Mapped[str] = mapped_column(String(128), default="")
    source: Mapped[str | None] = mapped_column(String(64))
    promo_code: Mapped[str | None] = mapped_column(String(32))
    blocked: Mapped[bool] = mapped_column(Boolean, default=False)
    lang: Mapped[str | None] = mapped_column(String(8))  # None until the user picks one
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    # What the order is called: «🎬 Видео ×3»; `content` holds the links it handed out.
    product_name: Mapped[str] = mapped_column(String(64))
    price_cents: Mapped[int] = mapped_column(Integer)
    discount_cents: Mapped[int] = mapped_column(Integer, default=0)
    total_cents: Mapped[int] = mapped_column(Integer)
    promo_code: Mapped[str | None] = mapped_column(String(32))
    status: Mapped[str] = mapped_column(String(16), default="pending")
    content: Mapped[str] = mapped_column(Text, default="")
    # Where the order came from: "video" (videos from «🎬 Купить видео») or "game" (a game
    # prize); "shop" is what an order made by hand gets.
    source: Mapped[str] = mapped_column(String(8), default="shop", server_default="shop")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class StarsPayment(Base):
    """Every successful Telegram Stars payment, saved before anything is done with it.

    status: "new" (to be settled; the background job retries it), "credited" (settled: invoice_id
    is the invoice it paid), "manual" (could not be matched to an invoice: the admins deal with
    it), "refunded" (Telegram took it back)."""

    __tablename__ = "stars_payments"

    id: Mapped[int] = mapped_column(primary_key=True)
    charge_id: Mapped[str] = mapped_column(String(255), unique=True)
    payer_id: Mapped[int | None] = mapped_column(BigInteger)  # from the update, never the payload
    payload: Mapped[str] = mapped_column(String(255))
    currency: Mapped[str] = mapped_column(String(8))
    total_amount: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), default="new")
    invoice_id: Mapped[int | None] = mapped_column(ForeignKey("invoices.id", ondelete="SET NULL"))
    received_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class PromoCode(Base):
    __tablename__ = "promo_codes"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    kind: Mapped[str] = mapped_column(String(8))
    value: Mapped[int] = mapped_column(Integer)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime)
    max_uses: Mapped[int | None] = mapped_column(Integer)
    uses: Mapped[int] = mapped_column(Integer, default=0)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    # A personal code (from an automatic notification): only this user can enter it, and it
    # ends at `expires_at` to the minute instead of at the end of that day.
    owner_id: Mapped[int | None] = mapped_column(BigInteger)

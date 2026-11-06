from datetime import datetime
from typing import Literal

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

OpKind = Literal[
    "topup",
    "purchase",
    "refund",
    "referral",
    "admin",
    "other",
    "debt",
    "stars_refund",
    "copier",
    "copier_refund",
    "game",
]


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    username: Mapped[str | None] = mapped_column(String(64))
    first_name: Mapped[str] = mapped_column(String(128), default="")
    source: Mapped[str | None] = mapped_column(String(64))
    # Referrals are gone: these two columns are only kept until the migration that drops them.
    referrer_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL")
    )
    balance_cents: Mapped[int] = mapped_column(Integer, default=0)
    ref_earned_cents: Mapped[int] = mapped_column(Integer, default=0)
    # Money the user owes the shop (a stars refund) that the balance could
    # not cover; every later credit pays it off first.
    debt_cents: Mapped[int] = mapped_column(Integer, default=0)
    promo_code: Mapped[str | None] = mapped_column(String(32))
    blocked: Mapped[bool] = mapped_column(Boolean, default=False)
    lang: Mapped[str | None] = mapped_column(String(8))  # None until the user picks one
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    # Catalog orders are gone: product_id, stock_fields and ref_bonus_cents are only kept until the
    # migration that drops them. A video order's `product_name` is its title.
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"))
    product_name: Mapped[str] = mapped_column(String(64))
    price_cents: Mapped[int] = mapped_column(Integer)
    discount_cents: Mapped[int] = mapped_column(Integer, default=0)
    total_cents: Mapped[int] = mapped_column(Integer)
    promo_code: Mapped[str | None] = mapped_column(String(32))
    status: Mapped[str] = mapped_column(String(16), default="pending")
    content: Mapped[str] = mapped_column(Text, default="")
    stock_fields: Mapped[list[dict]] = mapped_column(JSON, default=list)
    ref_bonus_cents: Mapped[int] = mapped_column(Integer, default=0)
    # Where the order came from: "game" (a game prize), "video" (videos from «🎬 Купить видео»)
    # or "shop" (an old catalog order).
    source: Mapped[str] = mapped_column(String(8), default="shop", server_default="shop")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class TopUp(Base):
    __tablename__ = "topups"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    method: Mapped[str] = mapped_column(String(16))
    external_id: Mapped[str | None] = mapped_column(String(128), unique=True)
    amount_cents: Mapped[int] = mapped_column(Integer)
    pay_url: Mapped[str | None] = mapped_column(String(512))
    status: Mapped[str] = mapped_column(String(16), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    # UTC end of the invoice's lifetime, fixed when it is issued: a later change of the lifetime
    # setting never shortens or extends an invoice already handed out.
    expires_at: Mapped[datetime | None] = mapped_column(DateTime)
    # Telegram Stars only: the star price of the invoice and the charge id needed for a refund.
    stars: Mapped[int | None] = mapped_column(Integer)
    # Unique: one stars payment is credited by exactly one top-up row (NULLs do not collide).
    stars_charge_id: Mapped[str | None] = mapped_column(String(128), unique=True, index=True)
    # «🎬 Купить видео» paid by this invoice: once credited, this many videos are bought from the
    # balance. Cleared in the purchase's transaction, so they are bought exactly once.
    videos: Mapped[int | None] = mapped_column(Integer)


class StarsPayment(Base):
    """Every successful Telegram Stars payment, saved before any balance moves.

    status: "new" (to be credited; the background job retries it), "credited" (topup_id is the
    row that put the dollars on the balance), "manual" (cannot be converted: admins credit it)."""

    __tablename__ = "stars_payments"

    id: Mapped[int] = mapped_column(primary_key=True)
    charge_id: Mapped[str] = mapped_column(String(255), unique=True)
    payer_id: Mapped[int | None] = mapped_column(BigInteger)  # from the update, never the payload
    payload: Mapped[str] = mapped_column(String(255))
    currency: Mapped[str] = mapped_column(String(8))
    total_amount: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), default="new")
    topup_id: Mapped[int | None] = mapped_column(ForeignKey("topups.id", ondelete="SET NULL"))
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


class BalanceOp(Base):
    """One balance movement. Rows are only written by UserRepo.add_balance, in the same
    transaction as the users.balance_cents update, so sum(delta_cents) always equals the balance."""

    __tablename__ = "balance_ops"
    __table_args__ = (Index("ix_balance_ops_user_id_id", "user_id", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    delta_cents: Mapped[int] = mapped_column(Integer)
    balance_after_cents: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String(16))
    topup_id: Mapped[int | None] = mapped_column(ForeignKey("topups.id", ondelete="SET NULL"))
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"))
    admin_id: Mapped[int | None] = mapped_column(BigInteger)  # telegram id of the admin
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

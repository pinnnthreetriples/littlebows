from datetime import datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

OFFER_STATUSES = ("draft", "on_sale", "hidden", "sold_out_manual")
PURCHASE_STATUSES = ("held", "sold", "released", "expired", "refund_due", "refunded")
LIVE = "status IN ('held','sold')"


class PremiumOffer(Base):
    """One premium video on sale: a post of the premium channel with its own price and edition.

    `name` and `description` are Russian, `names` and `texts` hold the other languages (like a
    tariff's). Sold copies are never stored as a counter: they are the rows of `premium_purchases`
    (repos/premium_stock.py), so a refund or a restock cannot make a counter lie."""

    __tablename__ = "premium_offers"
    __table_args__ = (CheckConstraint("stock_total >= 0", name="ck_premium_offers_stock"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    link_id: Mapped[int] = mapped_column(
        ForeignKey("video_links.id", ondelete="RESTRICT"), unique=True
    )
    name: Mapped[str] = mapped_column(String(64), default="")
    names: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")
    description: Mapped[str] = mapped_column(Text, default="")
    entities: Mapped[list[dict]] = mapped_column(JSON, default=list, server_default="[]")
    texts: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")
    # The teaser of the card, one for every language (the same slot as a screen's media).
    media_kind: Mapped[str] = mapped_column(String(12), default="photo", server_default="photo")
    media_file_id: Mapped[str | None] = mapped_column(String(512))
    media_spoiler: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    media_caption_above: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    price_stars: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    price_cents: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    stock_total: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # draft | on_sale | hidden | sold_out_manual; "sold out" by the stock is computed, not stored.
    status: Mapped[str] = mapped_column(String(16), default="draft", server_default="draft")
    starts_at: Mapped[datetime | None] = mapped_column(DateTime)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime)
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class PremiumPurchase(Base):
    """A copy of an offer held for a buyer, sold to them, or owed back to them.

    status: "held" (reserved until `expires_at`), "sold" (paid and counted), "released" (the hold
    was given up: the provider refused a link; the copy is free again, `invoice_id` is dropped),
    "expired" (the hold ended unpaid: the same, and it counts as a strike against the buyer),
    "refund_due" (paid but no copy
    was left: the admins return the money by hand), "refunded" (the money was returned, or
    Telegram took the stars back before the video was given). A buyer holds at most one live copy
    of an offer: the partial unique index counts "held" and "sold" only."""

    __tablename__ = "premium_purchases"
    __table_args__ = (
        Index("uq_premium_one_copy", "offer_id", "user_id", unique=True, sqlite_where=text(LIVE)),
        Index("ix_premium_purchases_offer_id_status", "offer_id", "status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    offer_id: Mapped[int] = mapped_column(ForeignKey("premium_offers.id", ondelete="RESTRICT"))
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    invoice_id: Mapped[int | None] = mapped_column(
        ForeignKey("invoices.id", ondelete="SET NULL"), unique=True
    )
    status: Mapped[str] = mapped_column(String(12), default="held", server_default="held")
    expires_at: Mapped[datetime | None] = mapped_column(DateTime)
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"))
    # When the admins were last told about a "refund_due" row: one message, then one a day.
    alerted_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class PremiumWaiter(Base):
    """A buyer who asked to hear when an offer (or, with no offer, any new one) is on sale."""

    __tablename__ = "premium_waiters"
    __table_args__ = (
        UniqueConstraint("offer_id", "user_id", name="uq_premium_waiters_offer_user"),
        Index(
            "uq_premium_waiters_general",
            "user_id",
            unique=True,
            sqlite_where=text("offer_id IS NULL"),
        ),
        Index("ix_premium_waiters_offer_id_notify_due", "offer_id", "notify_due"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    offer_id: Mapped[int | None] = mapped_column(
        ForeignKey("premium_offers.id", ondelete="CASCADE")
    )
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    notify_due: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    notified_at: Mapped[datetime | None] = mapped_column(DateTime)

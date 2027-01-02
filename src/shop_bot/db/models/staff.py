"""Employee referral links, user attributions, click logs, and immutable payroll ledger.

All monetary values in `staff_ledger` are stored in integer USD micro-dollars ($1 = 1_000_000
micros) and rates in basis points (100% = 10_000 bps) so fractional commissions never drift and
asymmetric Stars FX (receipt vs payout) is frozen per event.
"""

from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

STAFF_STATUSES = ("active", "paused", "archived")
LEDGER_EVENTS = ("sale", "refund", "payout_deduct", "adjust", "salary_payout", "void")
REVIEW_FLAGS = ("", "self_ref", "banned", "linked", "guest_existing")
REVIEW_STATES = ("", "approved", "rejected")


class StaffMember(Base):
    """An employee who brings traffic via personal links and earns a commission (%)."""

    __tablename__ = "staff_members"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(64))
    # Optional Telegram account for self-view (/staff) and self-referral detection.
    telegram_id: Mapped[int | None] = mapped_column(BigInteger, unique=True, index=True)
    status: Mapped[str] = mapped_column(String(16), default="active", server_default="active")
    # Commission rates in basis points (0..10_000): 5000 = 50%, 10000 = 100%.
    rate_shop_bps: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    rate_games_bps: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Stars hold defaults to 22 days (> 21d Telegram window + 10:00 payments_check buffer).
    stars_hold_days: Mapped[int] = mapped_column(Integer, default=22, server_default="22")
    crypto_hold_hours: Mapped[int] = mapped_column(Integer, default=24, server_default="24")
    deduct_payouts: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1")
    # None = lifetime LTV attribution; N = N days from attributed_at.
    window_days: Mapped[int | None] = mapped_column(Integer)
    # Bumped atomically on each salary payout to serialize concurrent payout presses.
    payout_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class StaffLink(Base):
    """One tracking link owned by a staff member; its code works on bot, site /w/, and Mini App."""

    __tablename__ = "staff_links"

    id: Mapped[int] = mapped_column(primary_key=True)
    staff_id: Mapped[int] = mapped_column(
        ForeignKey("staff_members.id", ondelete="CASCADE"), index=True
    )
    code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(64), default="", server_default="")
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class UserAttribution(Base):
    """First-touch link attribution of a buyer; `staff_id` and `expires_at` are frozen at signup."""

    __tablename__ = "user_attributions"
    __table_args__ = (
        Index("ix_user_attributions_staff_at", "staff_id", "attributed_at"),
        Index("ix_user_attributions_link_at", "link_id", "attributed_at"),
    )

    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    staff_id: Mapped[int] = mapped_column(ForeignKey("staff_members.id"))
    link_id: Mapped[int] = mapped_column(ForeignKey("staff_links.id"))
    channel: Mapped[str] = mapped_column(String(8), default="bot", server_default="bot")
    attributed_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    expires_at: Mapped[datetime | None] = mapped_column(DateTime)


class LinkClick(Base):
    """Click/entry log for staff links: distinguishes new signups, returning taps, and web visits."""

    __tablename__ = "link_clicks"
    __table_args__ = (
        Index("ix_link_clicks_link_at", "link_id", "created_at"),
        Index("ix_link_clicks_dedup_key", "dedup_key", unique=True),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    link_id: Mapped[int] = mapped_column(
        ForeignKey("staff_links.id", ondelete="CASCADE"), index=True
    )
    channel: Mapped[str] = mapped_column(String(8))  # "bot", "web", "webapp"
    kind: Mapped[str] = mapped_column(String(12))  # "new", "returning", "visit"
    visitor_hash: Mapped[str | None] = mapped_column(String(32))
    dedup_key: Mapped[str | None] = mapped_column(String(96))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class StaffLedger(Base):
    """Append-only payroll ledger (protected by `staff_ledger_never_deleted` trigger).

    Positive `commission_usd_micros`: earnings (sale, positive adjust).
    Negative `commission_usd_micros`: reversals (refund, payout_deduct, void, salary_payout).
    `buyer_id` has no FK to `users` so web-guest merges never delete or rewrite audit history.
    """

    __tablename__ = "staff_ledger"
    __table_args__ = (
        Index("ix_staff_ledger_staff_created", "staff_id", "created_at"),
        Index("ix_staff_ledger_staff_hold", "staff_id", "hold_until"),
        Index("ix_staff_ledger_buyer_kind", "buyer_id", "event_type"),
        Index("ix_staff_ledger_parent", "parent_entry_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    staff_id: Mapped[int] = mapped_column(ForeignKey("staff_members.id"), index=True)
    link_id: Mapped[int | None] = mapped_column(ForeignKey("staff_links.id"))
    buyer_id: Mapped[int | None] = mapped_column(BigInteger)
    event_type: Mapped[str] = mapped_column(String(16))
    idempotency_key: Mapped[str] = mapped_column(String(64), unique=True)
    invoice_id: Mapped[int | None] = mapped_column(Integer, index=True)
    payout_id: Mapped[int | None] = mapped_column(Integer, index=True)
    parent_entry_id: Mapped[int | None] = mapped_column(ForeignKey("staff_ledger.id"))
    goods_kind: Mapped[str] = mapped_column(String(16), default="", server_default="")
    method: Mapped[str] = mapped_column(String(16), default="", server_default="")
    gross_stars: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    gross_cents: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    fee_bps: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    rate_bps: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    stars_rate_micros: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    net_usd_micros: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    commission_usd_micros: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    hold_until: Mapped[datetime | None] = mapped_column(DateTime)
    review_flag: Mapped[str] = mapped_column(String(24), default="", server_default="")
    review_state: Mapped[str] = mapped_column(String(12), default="", server_default="")
    note: Mapped[str] = mapped_column(String(160), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class StaffPayoutPolicy(Base):
    """Immutable per-(payout, staff) deduction policy & FX snapshot captured on payout send."""

    __tablename__ = "staff_payout_policies"
    __table_args__ = (Index("ix_staff_payout_policies_payout", "payout_id"),)

    payout_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    staff_id: Mapped[int] = mapped_column(ForeignKey("staff_members.id"), primary_key=True)
    deduct: Mapped[bool] = mapped_column(Boolean)
    stars_rate_micros: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

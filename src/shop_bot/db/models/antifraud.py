from datetime import datetime

from sqlalchemy import (
    BigInteger,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class UserSignal(Base):
    """Hashed client network/device signal observed on Mini App API calls (services/games/antifraud.py).

    Stores SHA-256 prefixes (never raw IPs or User-Agent strings) so admins can spot multi-account
    farms sharing an IP or device without retaining raw PII."""

    __tablename__ = "user_signals"
    __table_args__ = (
        UniqueConstraint("user_id", "ip_hash", "ua_hash", name="uq_user_signals_triple"),
        Index("ix_user_signals_ip", "ip_hash"),
        Index("ix_user_signals_ua", "ua_hash"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    ip_hash: Mapped[str] = mapped_column(String(32))
    ua_hash: Mapped[str] = mapped_column(String(32))
    seen_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class LinkedGroup(Base):
    """New accounts seen with the same (IP + device) pair, told to the admins in one message
    (services/games/linked.py). `verdict`: "" (no answer yet), «different» (different people: the
    pair is never told about again) or «fraud» (the owner blocked its members)."""

    __tablename__ = "linked_groups"
    __table_args__ = (Index("ix_linked_groups_pair", "ip_hash", "ua_hash"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    ip_hash: Mapped[str] = mapped_column(String(32))
    ua_hash: Mapped[str] = mapped_column(String(32))
    verdict: Mapped[str] = mapped_column(String(16), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class LinkedMember(Base):
    """An account of a group as it was when the admins were told: the buttons act on these alone."""

    __tablename__ = "linked_members"

    group_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("linked_groups.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )

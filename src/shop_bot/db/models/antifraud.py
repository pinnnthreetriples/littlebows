from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, String, UniqueConstraint, func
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

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

TARGET_MAX, VALUE_MAX = 200, 160


class AdminAction(Base):
    """What an admin did (services/admin_journal.py). No foreign keys: a row outlives the admin,
    the player and the goods it names, and never stops them from being deleted."""

    __tablename__ = "admin_actions"

    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), index=True)
    admin_id: Mapped[int] = mapped_column(BigInteger)
    action: Mapped[str] = mapped_column(String(32))
    target: Mapped[str] = mapped_column(String(TARGET_MAX), default="")
    before: Mapped[str] = mapped_column(String(VALUE_MAX), default="")
    after: Mapped[str] = mapped_column(String(VALUE_MAX), default="")

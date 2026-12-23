from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class AdminAlert(Base):
    """A message to the admins that none of them has yet (services/admin_alerts.py). It names people
    in its text only: a row never stops anybody from being deleted."""

    __tablename__ = "admin_alerts"

    id: Mapped[int] = mapped_column(primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime)  # UTC
    next_at: Mapped[datetime] = mapped_column(DateTime)  # UTC; the job leaves it alone until then
    text: Mapped[str] = mapped_column(Text)
    buttons: Mapped[list[list[dict[str, Any]]]] = mapped_column(JSON, default=list)
    others: Mapped[str | None] = mapped_column(String(200), nullable=True)

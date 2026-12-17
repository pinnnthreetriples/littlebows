"""The admin's one-off broadcast while it is being sent: what goes out and how far it has got, so
a restart in the middle continues it. The row is deleted once everybody's turn has come."""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, BigInteger, DateTime, Integer, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class OneOffBroadcast(Base):
    __tablename__ = "one_off_broadcasts"
    __table_args__ = (UniqueConstraint("chat_id", "message_id"),)  # a double tap starts one

    id: Mapped[int] = mapped_column(primary_key=True)
    chat_id: Mapped[int] = mapped_column(BigInteger)  # the admin's chat with the draft
    message_id: Mapped[int] = mapped_column(Integer)
    draft: Mapped[dict[str, Any]] = mapped_column(JSON)
    # People are written in the order of their ids. This is the last one whose turn came: saved
    # before the send, so a restart may miss that one person and never writes anybody twice.
    cursor: Mapped[int] = mapped_column(BigInteger, default=0)
    delivered: Mapped[int] = mapped_column(Integer, default=0)
    blocked: Mapped[int] = mapped_column(Integer, default=0)
    failed: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime)

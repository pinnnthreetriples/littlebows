"""When the bot could reach a player and when it could not, for the owner's statistics
(services/games/asked_report.py): `users.blocked` holds only how it is now."""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

REMINDED, LEFT, BACK = "reminded", "blocked", "back"


class ContactMove(Base):
    """`kind`: «reminded» (the reminder of the free try went out, services/games/reminder.py),
    «blocked» (the bot learnt that the user blocked it), «back» (they can be written to again).
    Kept for KEEP days of the journal (services/admin_journal.py)."""

    __tablename__ = "contact_moves"
    __table_args__ = (Index("ix_contact_moves_kind_at", "kind", "at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(8))
    at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())  # UTC

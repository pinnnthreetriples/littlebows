"""The newbie's timed messages (services/newbie_pings.py): one row per message a person was sent,
written before it goes out, so nobody gets the same message twice, even across a restart.

status: "sending" (row written, message on its way), "done" (sent), "failed" (the messenger
refused: blocked bot), "retry" (Telegram asked to wait: sent on a later tick if still due),
"skipped" (it would have given the discount, but the person had one; or no longer due)."""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class NewbiePing(Base):
    __tablename__ = "newbie_pings"
    __table_args__ = (UniqueConstraint("user_id", "kind"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(8), default="sending")
    sent_at: Mapped[datetime] = mapped_column(DateTime)  # UTC

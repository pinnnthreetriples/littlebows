"""The newbie's timed messages (services/newbie_pings.py): one row per message a person was sent,
written before it goes out, so nobody gets the same message twice, even across a restart.

status: "sending" (row written, message on its way), "done" (sent), "failed" (the messenger
refused: blocked bot; or the bot broke on it), "retry" (Telegram asked to wait: sent on a later tick if still due),
"skipped" (it would have given the discount, but the person had one; or no longer due).

`message_id`: the message as sent, until it is deleted (services/ping_cleanup.py): then `GONE`;
NULL on a row of a message never sent, or sent before the ids were kept (services/ping_legacy.py).
`on_site`: it is on the web chat's page (a guest's), not in the Telegram chat. The row stays when
the message goes: it is what says the person had it."""

from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

GONE = 0  # `message_id` of a message deleted or let go: no message has this id


class NewbiePing(Base):
    __tablename__ = "newbie_pings"
    __table_args__ = (UniqueConstraint("user_id", "kind"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(8), default="sending")
    sent_at: Mapped[datetime] = mapped_column(DateTime)  # UTC
    message_id: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    on_site: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")

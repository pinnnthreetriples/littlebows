"""Automatic notifications: a rule says whom to write, when and what; a send row is one delivery.

A rule fires once per user: `delay_minutes` after the user first opened the bot, if the user
has done none of the things in `stop_on` by then. Its text, photo and buttons are the DB screen
`screen_key`, edited like any other screen; the personal promo code and its timer are added below
the text by the bot."""

from datetime import datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

STOP_KINDS = ("order", "copier", "topup")


class AutoNotice(Base):
    __tablename__ = "auto_notices"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(64))
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    screen_key: Mapped[str] = mapped_column(String(64), unique=True)
    delay_minutes: Mapped[int] = mapped_column(Integer, default=30)
    # "new": only users who joined at or after `since` (UTC, fixed when the rule is first
    # switched on); "all": everyone, the users already in the base included.
    audience: Mapped[str] = mapped_column(String(8), default="new")
    since: Mapped[datetime | None] = mapped_column(DateTime)
    stop_on: Mapped[list[str]] = mapped_column(JSON, default=lambda: list(STOP_KINDS))
    # The personal promo code: none when promo_value is 0.
    promo_kind: Mapped[str] = mapped_column(String(8), default="percent")
    promo_value: Mapped[int] = mapped_column(Integer, default=50)
    promo_hours: Mapped[int] = mapped_column(Integer, default=24)
    promo_prefix: Mapped[str] = mapped_column(String(16), default="NEW")
    timer: Mapped[bool] = mapped_column(Boolean, default=True)
    # Lines under the text: {code} is the promo code, {time} the time left.
    code_line: Mapped[str] = mapped_column(Text)
    timer_line: Mapped[str] = mapped_column(Text)
    expired_line: Mapped[str] = mapped_column(Text)
    used_line: Mapped[str] = mapped_column(Text)
    # Formatting of those lines (premium emoji, bold…): line name -> its message entities.
    line_entities: Mapped[dict[str, list[dict]]] = mapped_column(
        JSON, default=dict, server_default="{}"
    )
    # The lines in other languages: language -> line name -> {"text", "entities"}.
    line_texts: Mapped[dict[str, dict[str, dict]]] = mapped_column(
        JSON, default=dict, server_default="{}"
    )
    # The timer shows seconds and moves every second for this many minutes after the message
    # arrives and before the code burns; in between it moves once a minute (Telegram limits).
    fast_first: Mapped[int] = mapped_column(Integer, default=10, server_default="10")
    fast_last: Mapped[int] = mapped_column(Integer, default=10, server_default="10")
    sort: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class NoticeSend(Base):
    """One rule delivered to one user, written before the message goes out: a rule never
    reaches a user twice, even if the bot stops halfway.

    status: "sending" (row written, message on its way), "live" (the timer is running),
    "done" (no timer, or it has finished), "failed" (Telegram refused: blocked bot)."""

    __tablename__ = "notice_sends"
    __table_args__ = (UniqueConstraint("notice_id", "user_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    notice_id: Mapped[int] = mapped_column(ForeignKey("auto_notices.id", ondelete="CASCADE"))
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    status: Mapped[str] = mapped_column(String(8), default="sending")
    message_id: Mapped[int | None] = mapped_column(Integer)
    promo_id: Mapped[int | None] = mapped_column(ForeignKey("promo_codes.id", ondelete="SET NULL"))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime)  # UTC end of the promo code
    shown: Mapped[str] = mapped_column(String(32), default="")  # the timer value on screen
    sent_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    touched_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

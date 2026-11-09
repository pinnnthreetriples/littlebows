"""Repeating broadcasts: one message (or several taking turns) the bot sends to everyone by itself.

A broadcast keeps its messages in the database (type, file_id, text, entities), so it does not
depend on any chat message staying alive. Its schedule is one of two modes, and the moment of the
next send is stored in `RepeatSlot` rows, so a restart neither loses nor repeats a send."""

from datetime import date, datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    Date,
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

MODES = ("interval", "daily")
STEPS = 4  # the creation wizard


class RepeatBroadcast(Base):
    __tablename__ = "repeat_broadcasts"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(64))
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    # The wizard step the owner is on (1..STEPS); 0 once the setup is finished or never wizard-made.
    step: Mapped[int] = mapped_column(Integer, default=0)
    # "interval": every `interval_minutes`, the first send on switch-on; "daily": on `weekdays`
    # (0 = Monday) at `at_time` (HH:MM, the shop's time zone), `lang_times` has another time for
    # the users of a language (language -> HH:MM).
    mode: Mapped[str] = mapped_column(String(8), default="interval")
    interval_minutes: Mapped[int] = mapped_column(Integer, default=180)
    weekdays: Mapped[list[int]] = mapped_column(JSON, default=lambda: list(range(7)))
    at_time: Mapped[str] = mapped_column(String(5), default="12:00")
    lang_times: Mapped[dict[str, str]] = mapped_column(JSON, default=dict)
    # The previous message of this broadcast is deleted for a person when the new one arrives.
    delete_previous: Mapped[bool] = mapped_column(Boolean, default=True)
    until_date: Mapped[date | None] = mapped_column(Date)  # the last day (shop time); empty: never
    runs: Mapped[int] = mapped_column(Integer, default=0)
    delivered: Mapped[int] = mapped_column(Integer, default=0)
    blocked: Mapped[int] = mapped_column(Integer, default=0)
    failed: Mapped[int] = mapped_column(Integer, default=0)
    last_sent_at: Mapped[datetime | None] = mapped_column(DateTime)
    sort: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class RepeatSlot(Base):
    """When one group of people is written next. `lang` is "" for everyone (the only slot of an
    interval broadcast, and the people of a daily one whose language has no time of its own) or a
    language code with its own time. `cursor` counts the sends: it picks the message that goes."""

    __tablename__ = "repeat_slots"
    __table_args__ = (UniqueConstraint("broadcast_id", "lang"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    broadcast_id: Mapped[int] = mapped_column(
        ForeignKey("repeat_broadcasts.id", ondelete="CASCADE")
    )
    lang: Mapped[str] = mapped_column(String(8), default="")
    next_run_at: Mapped[datetime | None] = mapped_column(DateTime)  # UTC; None: nothing planned
    cursor: Mapped[int] = mapped_column(Integer, default=0)


class RepeatMessage(Base):
    """One message of a broadcast. `kind` is text, photo or video; `variants` are the same in other
    languages: language -> {"kind", "file_id", "text", "entities"}; `buttons` are link buttons."""

    __tablename__ = "repeat_messages"

    id: Mapped[int] = mapped_column(primary_key=True)
    broadcast_id: Mapped[int] = mapped_column(
        ForeignKey("repeat_broadcasts.id", ondelete="CASCADE")
    )
    pos: Mapped[int] = mapped_column(Integer, default=0)
    kind: Mapped[str] = mapped_column(String(8), default="text")
    file_id: Mapped[str | None] = mapped_column(String(512))
    text: Mapped[str] = mapped_column(Text, default="")
    entities: Mapped[list[dict]] = mapped_column(JSON, default=list)
    variants: Mapped[dict[str, dict]] = mapped_column(JSON, default=dict)
    buttons: Mapped[list[dict]] = mapped_column(JSON, default=list)


class RepeatDelivery(Base):
    """The last message of a broadcast that reached one person: the next one deletes it."""

    __tablename__ = "repeat_deliveries"
    __table_args__ = (UniqueConstraint("broadcast_id", "user_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    broadcast_id: Mapped[int] = mapped_column(
        ForeignKey("repeat_broadcasts.id", ondelete="CASCADE")
    )
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    message_id: Mapped[int] = mapped_column(Integer)
    sent_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

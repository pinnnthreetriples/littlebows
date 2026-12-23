from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class SectionVisit(Base):
    """The first time a user opened a section («videos», «full_access», «games»); naive UTC."""

    __tablename__ = "section_visits"

    user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    section: Mapped[str] = mapped_column(String(16), primary_key=True)
    first_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class DayVisit(Base):
    """A person was active on a shop day in a place: «bot», «game» or «site». One row a day for each,
    whatever they did there (services/day_visits.py). `first_at` (naive UTC) is when they came that
    day; the statistics count by it, so a period always takes a person's whole day or, up to a
    moment, whoever had come by then."""

    __tablename__ = "day_visits"
    __table_args__ = (Index("ix_day_visits_first_at", "first_at"),)

    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    day: Mapped[str] = mapped_column(String(10), primary_key=True)  # 2026-12-23, shop time
    place: Mapped[str] = mapped_column(String(4), primary_key=True)
    first_at: Mapped[datetime] = mapped_column(DateTime)

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class SectionVisit(Base):
    """The first time a user opened a section («videos», «full_access», «games»); naive UTC."""

    __tablename__ = "section_visits"

    user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    section: Mapped[str] = mapped_column(String(16), primary_key=True)
    first_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

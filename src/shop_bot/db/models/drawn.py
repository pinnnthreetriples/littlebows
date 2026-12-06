from datetime import datetime

from sqlalchemy import DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class DrawnFile(Base):
    """A picture the bot drew (services/cards), uploaded to Telegram: the file id it got, under
    the picture's key. Kept across restarts, so a picture already uploaded is never sent again."""

    __tablename__ = "drawn_files"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    file_id: Mapped[str] = mapped_column(String(256))
    made_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

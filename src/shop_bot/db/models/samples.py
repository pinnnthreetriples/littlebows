"""«🎞 Пробники»: short preview videos the players watched in the Mini App before they buy.

The feature is gone (2026-12-25): nothing reads or writes the table. The table itself stays until a
pull request of its own drops it."""

from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

TITLE_MAX = 64
TEXT_MAX = 300


class Sample(Base):
    __tablename__ = "samples"

    id: Mapped[int] = mapped_column(primary_key=True)
    position: Mapped[int] = mapped_column(Integer, default=0)
    title: Mapped[str] = mapped_column(String(TITLE_MAX))
    description: Mapped[str] = mapped_column(String(TEXT_MAX), default="", server_default="")
    titles: Mapped[dict] = mapped_column(JSON, default=dict)
    texts: Mapped[dict] = mapped_column(JSON, default=dict)
    video_file_id: Mapped[str] = mapped_column(String(255))
    cover_file_id: Mapped[str | None] = mapped_column(String(255), default=None)
    video_path: Mapped[str] = mapped_column(String(128))
    cover_path: Mapped[str | None] = mapped_column(String(128), default=None)
    visible: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )

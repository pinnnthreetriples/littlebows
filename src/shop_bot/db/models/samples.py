"""«🎞 Пробники»: short preview videos the players watched in the Mini App before they buy.

The feature was removed on 2026-12-21; the table is kept until a separate pull request drops it.

The owner sends or forwards a video to the bot (services/sample_intake.py); the bot downloads it
once into `Settings.samples_dir`, and the Mini App plays it from our server. `video_path` and
`cover_path` are file names inside that folder. `title` and `description` are the owner's Russian
texts; `titles[lang]` and `texts[lang]` are their translations (services/samples.py). A new
sample is a hidden draft until the owner shows it."""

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

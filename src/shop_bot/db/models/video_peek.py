from datetime import datetime

from sqlalchemy import JSON, BigInteger, Boolean, DateTime, Float, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

# What became of a video's piece: made, the video too big for the bot to fetch (Telegram gives a
# bot files up to 20 MB), no video in the post, failed (tried again later), or taken away by the
# owner (never made again).
STATES = ("ready", "big", "none", "failed", "off")


class VideoPeek(Base):
    """The blurred piece of one video of the archive that the game shows before the video
    is opened (services/peek). Cut only from that very video; its source is deleted at once."""

    __tablename__ = "video_peeks"

    link_id: Mapped[int] = mapped_column(
        ForeignKey("video_links.id", ondelete="CASCADE"), primary_key=True
    )
    state: Mapped[str] = mapped_column(String(8))
    # The picture's file name in `Settings.peeks_dir`, a random word: its address cannot be guessed.
    token: Mapped[str | None] = mapped_column(String(32), unique=True)
    # The bot's own copy of the video (a forwarded post's file), so a new cut needs no new forward.
    file_id: Mapped[str | None] = mapped_column(String(512))
    size: Mapped[int | None] = mapped_column(BigInteger)
    attempts: Mapped[int] = mapped_column(default=0, server_default="0")
    error: Mapped[str] = mapped_column(String(256), default="", server_default="")
    next_at: Mapped[datetime | None] = mapped_column(DateTime)
    # Manual cut made by the owner in the Mini App's preview editor (services/peek_studio.py):
    # `manual` stops the background queue from replacing it; `clips` holds [{start, end, frames}],
    # `blur` the chosen blur radius, `frames` the sheet's frame count.
    manual: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    clips: Mapped[list[dict] | None] = mapped_column(JSON, default=None)
    blur: Mapped[float | None] = mapped_column(Float, default=None)
    frames: Mapped[int | None] = mapped_column(Integer, default=None)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )

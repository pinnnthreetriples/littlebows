from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column, validates

from shop_bot.db.base import Base

ROLES = ("regular", "starter", "premium")


class VideoLink(Base):
    """One video of the archive «🎬 Купить видео» sells: a link (a Mega file) the admin added."""

    __tablename__ = "video_links"

    id: Mapped[int] = mapped_column(primary_key=True)
    url: Mapped[str] = mapped_column(String(512), unique=True)
    # Where the file lies in the admin's Mail.ru Cloud, when the link came from «Импорт из
    # Облака»: the next import skips what it already has.
    cloud_path: Mapped[str | None] = mapped_column(String(1024), unique=True, index=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1")
    # Which pool the video belongs to; written only through repos/video_roles.py.
    channel_role: Mapped[str] = mapped_column(
        String(8), default="regular", server_default="regular"
    )
    # Fail-closed mirror of `channel_role != 'regular'`: code from before roles never sees a
    # premium or a starter video as an ordinary one.
    starter_only: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    file_id: Mapped[str | None] = mapped_column(String(512))
    file_unique_id: Mapped[str | None] = mapped_column(String(128), index=True)
    media_kind: Mapped[str | None] = mapped_column(String(16))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    @validates("channel_role")
    def _mirror_role(self, _key: str, value: str) -> str:
        self.starter_only = value != ROLES[0]
        return value


class VideoAlias(Base):
    """A retained source address of an asset, including posts merged as identical files."""

    __tablename__ = "video_aliases"

    url: Mapped[str] = mapped_column(String(512), primary_key=True)
    link_id: Mapped[int] = mapped_column(
        ForeignKey("video_links.id", ondelete="CASCADE"), index=True
    )
    # The channel verified for this exact post address, independent of its asset identity.
    channel_id: Mapped[str | None] = mapped_column(String(24), index=True)


class VideoIssue(Base):
    """A video handed to a buyer: the next purchase picks the ones they have not had yet."""

    __tablename__ = "video_issues"
    __table_args__ = (Index("ix_video_issues_user_id_link_id", "user_id", "link_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    link_id: Mapped[int] = mapped_column(ForeignKey("video_links.id", ondelete="CASCADE"))
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class VideoDiscordSource(Base):
    """Where a video of the archive lies on Discord: the message in the private archive channel
    that the buyer's copy is forwarded from. A link without a row here is for Telegram buyers."""

    __tablename__ = "video_discord_sources"

    link_id: Mapped[int] = mapped_column(
        ForeignKey("video_links.id", ondelete="CASCADE"), primary_key=True
    )
    guild_id: Mapped[int] = mapped_column(BigInteger)
    channel_id: Mapped[int] = mapped_column(BigInteger, index=True)
    message_id: Mapped[int] = mapped_column(BigInteger, index=True)
    attachment_filename: Mapped[str] = mapped_column(String(256), default="")
    size: Mapped[int] = mapped_column(BigInteger, default=0)

"""The configured starter set and each buyer’s frozen membership with a consumed prefix."""

from sqlalchemy import BigInteger, Boolean, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class VideoStarterSlot(Base):
    __tablename__ = "video_starter_slots"

    position: Mapped[int] = mapped_column(primary_key=True)
    link_id: Mapped[int] = mapped_column(ForeignKey("video_links.id"), index=True)
    # Legacy marks are retained but have no effect on random draws.
    gift: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")


class VideoStarterPlan(Base):
    __tablename__ = "video_starter_plans"

    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id"), primary_key=True)
    next_position: Mapped[int] = mapped_column(default=0, server_default="0")
    target_count: Mapped[int] = mapped_column(default=0, server_default="0")


class VideoStarterItem(Base):
    __tablename__ = "video_starter_items"

    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("video_starter_plans.user_id"), primary_key=True
    )
    position: Mapped[int] = mapped_column(primary_key=True)
    link_id: Mapped[int] = mapped_column(ForeignKey("video_links.id"), index=True)

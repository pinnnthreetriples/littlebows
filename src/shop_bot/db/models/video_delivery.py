from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class VideoDelivery(Base):
    """One durable send attempt per video in a bought or won order."""

    __tablename__ = "video_deliveries"
    __table_args__ = (
        UniqueConstraint("order_id", "position", name="uq_video_delivery_position"),
        Index("ix_video_delivery_due", "status", "next_attempt_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"))
    position: Mapped[int]
    url: Mapped[str] = mapped_column(String(512))
    link_id: Mapped[int | None] = mapped_column(ForeignKey("video_links.id", ondelete="SET NULL"))
    file_id: Mapped[str | None] = mapped_column(String(512))
    media_kind: Mapped[str | None] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16), default="pending")
    attempts: Mapped[int] = mapped_column(default=0)
    token: Mapped[str | None] = mapped_column(String(32))
    started_at: Mapped[datetime | None] = mapped_column(DateTime)
    next_attempt_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    sent_message_id: Mapped[int | None]
    slot_message_id: Mapped[int | None]
    last_error: Mapped[str] = mapped_column(String(512), default="")
    alerted_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class VideoSendGate(Base):
    """Shared Telegram rate budget, including workers in different processes."""

    __tablename__ = "video_send_gates"
    scope: Mapped[str] = mapped_column(String(32), primary_key=True)
    ready_at: Mapped[datetime] = mapped_column(DateTime)

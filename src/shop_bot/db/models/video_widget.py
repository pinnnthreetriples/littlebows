from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, String, UniqueConstraint, func, text
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class VideoWidgetCard(Base):
    """One «Купить видео» widget message in a private chat (services/widgets).

    status: "sending" (the message is being sent), "active" (the one the user works with: at most
    one per user), "uncertain" (the send's outcome is unknown: never sent again), "closed" (the
    user left it, or a newer card replaced it), "dead" (Telegram says the message is gone).

    `op_*` is the one accepted purchase operation (kind "buy" or "free"; status "accepted", "done"
    or "failed"): the nonce the widget sent makes a repeated tap return the same result."""

    __tablename__ = "video_widget_cards"
    __table_args__ = (
        UniqueConstraint("chat_id", "message_id", name="uq_video_widget_message"),
        Index("ix_video_widget_user_status", "user_id", "status"),
        Index("ix_video_widget_invoice", "invoice_id"),
        Index("ix_video_widget_order", "order_id"),
        Index("ix_video_widget_dirty", "dirty", "next_pub_at"),
        Index(
            "uq_video_widget_one_active",
            "user_id",
            unique=True,
            sqlite_where=text("status = 'active'"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    chat_id: Mapped[int] = mapped_column(BigInteger)
    message_id: Mapped[int | None]
    lang: Mapped[str] = mapped_column(String(8))  # the language of the HTML that was sent
    template_version: Mapped[int]
    status: Mapped[str] = mapped_column(String(12), default="sending")
    rev: Mapped[int] = mapped_column(default=1)  # grows with every change of what the card shows
    count: Mapped[int]  # the videos chosen on the card
    invoice_id: Mapped[int | None] = mapped_column(ForeignKey("invoices.id", ondelete="SET NULL"))
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"))
    op_nonce: Mapped[str | None] = mapped_column(String(24))
    op_kind: Mapped[str | None] = mapped_column(String(8))
    op_count: Mapped[int | None]
    op_total: Mapped[int | None]  # the sum the widget showed when the operation was asked for
    op_invoice_id: Mapped[int | None]
    op_status: Mapped[str | None] = mapped_column(String(10))
    op_at: Mapped[datetime | None] = mapped_column(DateTime)
    # What the card shows changed outside a request: the publisher (PR 2) sends it to the widget.
    dirty: Mapped[bool] = mapped_column(default=False, server_default="0")
    dirty_at: Mapped[datetime | None] = mapped_column(DateTime)
    pub_rev: Mapped[int] = mapped_column(default=0, server_default="0")
    pub_hash: Mapped[str | None] = mapped_column(String(40))
    pub_attempts: Mapped[int] = mapped_column(default=0, server_default="0")
    next_pub_at: Mapped[datetime | None] = mapped_column(DateTime)
    pub_error: Mapped[str | None] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )

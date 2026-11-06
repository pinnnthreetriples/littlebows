"""Tables of removed features: the catalog, the channel copier and referrals.

Nothing in the code uses them any more. They stay here only so that the models match the schema
until the migration that drops them (and the old orders history) lands; then this file goes."""

from datetime import datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class ButtonLook:
    style: Mapped[str | None] = mapped_column(String(16), default=None)
    icon_emoji_id: Mapped[str | None] = mapped_column(String(64), default=None)


class Product(ButtonLook, Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(64))
    name_entities: Mapped[list[dict]] = mapped_column(JSON, default=list)
    description: Mapped[str] = mapped_column(Text, default="")
    entities: Mapped[list[dict]] = mapped_column(JSON, default=list)
    # Translations: {"de": {"name", "name_entities", "description", "entities"}}, each optional;
    # the columns above are Russian.
    texts: Mapped[dict[str, dict]] = mapped_column(JSON, default=dict, server_default="{}")
    photo_file_id: Mapped[str | None] = mapped_column(String(256))
    price_cents: Mapped[int] = mapped_column(Integer, default=0)
    delivery: Mapped[str] = mapped_column(String(8), default="manual")
    sort: Mapped[int] = mapped_column(Integer, default=0)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    stock_fields: Mapped[list[dict]] = mapped_column(JSON, default=list)
    # Delivery "file": every buyer gets this Telegram document; the stock is not used.
    file_id: Mapped[str | None] = mapped_column(String(256), default=None)
    file_name: Mapped[str | None] = mapped_column(String(128), default=None)
    # A promo video: the card gets «Смотреть видео», which sends it as a playable video.
    video_file_id: Mapped[str | None] = mapped_column(String(256), default=None)


class StockItem(Base):
    __tablename__ = "stock_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"))
    content: Mapped[str] = mapped_column(Text)
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"))


class CopierTask(Base):
    __tablename__ = "copier_tasks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    source: Mapped[str] = mapped_column(String(256))
    target: Mapped[str] = mapped_column(String(256))
    limit_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    media_filter: Mapped[str] = mapped_column(String(32), default="all")
    status: Mapped[str] = mapped_column(
        String(32), default="pending"
    )  # pending, running, completed, failed, cancelled
    copied_count: Mapped[int] = mapped_column(Integer, default=0)
    failed_count: Mapped[int] = mapped_column(Integer, default=0)
    skipped_count: Mapped[int] = mapped_column(Integer, default=0)
    preset: Mapped[str] = mapped_column(String(32), default="safe")
    clear_mode: Mapped[str] = mapped_column(String(16), default="none")  # none, all, selective
    filter_data: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    writer_kind: Mapped[str | None] = mapped_column(String(8), nullable=True)  # user, bot
    last_source_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    delete_before_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    emoji_stripped: Mapped[int] = mapped_column(Integer, default=0)
    # Posts this task copies (an album is one), how many are handled, and smoothed seconds per post.
    total_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    done_posts: Mapped[int] = mapped_column(Integer, default=0)
    pace_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    # What the start debited from the balance (0: free or admin) and how much of it came back.
    charged_cents: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    refunded_cents: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    started_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

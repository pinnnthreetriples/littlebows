from sqlalchemy import JSON, Boolean, ForeignKey, Integer, String, Text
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

from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from shop_bot.db.base import Base


class Screen(Base):
    __tablename__ = "screens"

    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(64), unique=True)
    title: Mapped[str] = mapped_column(String(128), default="")
    photo_file_id: Mapped[str | None] = mapped_column(String(256))
    text: Mapped[str] = mapped_column(Text, default="")
    entities: Mapped[list[dict]] = mapped_column(JSON, default=list)
    buttons: Mapped[list["Button"]] = relationship(
        back_populates="screen",
        cascade="all, delete-orphan",
        order_by="(Button.row, Button.pos)",
        lazy="selectin",
    )


class ScreenVersion(Base):
    __tablename__ = "screen_versions"

    id: Mapped[int] = mapped_column(primary_key=True)
    screen_id: Mapped[int] = mapped_column(ForeignKey("screens.id", ondelete="CASCADE"))
    photo_file_id: Mapped[str | None] = mapped_column(String(256))
    text: Mapped[str] = mapped_column(Text, default="")
    entities: Mapped[list[dict]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class Button(Base):
    __tablename__ = "buttons"

    id: Mapped[int] = mapped_column(primary_key=True)
    screen_id: Mapped[int] = mapped_column(ForeignKey("screens.id", ondelete="CASCADE"))
    row: Mapped[int] = mapped_column(Integer, default=0)
    pos: Mapped[int] = mapped_column(Integer, default=0)
    text: Mapped[str] = mapped_column(String(64))
    icon_emoji_id: Mapped[str | None] = mapped_column(String(64))
    style: Mapped[str | None] = mapped_column(String(16))
    action: Mapped[str] = mapped_column(String(512))
    visible: Mapped[bool] = mapped_column(Boolean, default=True)
    screen: Mapped[Screen] = relationship(back_populates="buttons")


class Setting(Base):
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str] = mapped_column(Text)

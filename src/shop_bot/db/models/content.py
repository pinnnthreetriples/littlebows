from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from shop_bot.db.base import Base


class MediaSlot:
    """The screen's one media. `photo_file_id` keeps its old name but holds the file id of a
    photo, a GIF or a video, as `media_kind` says."""

    photo_file_id: Mapped[str | None] = mapped_column(String(256))
    media_kind: Mapped[str] = mapped_column(String(12), default="photo", server_default="photo")
    media_spoiler: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    media_caption_above: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")


class Screen(MediaSlot, Base):
    __tablename__ = "screens"

    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(64), unique=True)
    title: Mapped[str] = mapped_column(String(128), default="")
    text: Mapped[str] = mapped_column(Text, default="")
    entities: Mapped[list[dict]] = mapped_column(JSON, default=list)
    # Translations: {"de": {"text": ..., "entities": [...]}}; `text` itself is Russian.
    texts: Mapped[dict[str, dict]] = mapped_column(JSON, default=dict, server_default="{}")
    buttons: Mapped[list["Button"]] = relationship(
        back_populates="screen",
        cascade="all, delete-orphan",
        order_by="(Button.row, Button.pos)",
        lazy="selectin",
    )


class ScreenVersion(MediaSlot, Base):
    __tablename__ = "screen_versions"

    id: Mapped[int] = mapped_column(primary_key=True)
    screen_id: Mapped[int] = mapped_column(ForeignKey("screens.id", ondelete="CASCADE"))
    lang: Mapped[str] = mapped_column(String(8), default="ru", server_default="ru")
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
    # A plain label, or {"text", "manual", "src"} for the owner's own (i18n.label_text reads both).
    texts: Mapped[dict[str, str | dict]] = mapped_column(JSON, default=dict, server_default="{}")
    icon_emoji_id: Mapped[str | None] = mapped_column(String(64))
    style: Mapped[str | None] = mapped_column(String(16))
    action: Mapped[str] = mapped_column(String(512))
    visible: Mapped[bool] = mapped_column(Boolean, default=True)
    screen: Mapped[Screen] = relationship(back_populates="buttons")


class Setting(Base):
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str] = mapped_column(Text)

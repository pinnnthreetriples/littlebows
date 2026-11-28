from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class DiscordUser(Base):
    __tablename__ = "discord_users"

    # The Discord snowflake.
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    username: Mapped[str | None] = mapped_column(String(64))
    display_name: Mapped[str] = mapped_column(String(128), default="")
    lang: Mapped[str | None] = mapped_column(String(8))  # None until the user picks one
    locale: Mapped[str | None] = mapped_column(String(16))  # the Discord client locale seen last
    dm_channel_id: Mapped[int | None] = mapped_column(BigInteger)  # the private chat, once opened
    banned: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime)

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class WebAccess(Base):
    """The web version of the bot for one Telegram user (services/web_access.py).

    The code itself is never stored, only its hash. `version` is written into every session the
    site hands out: «Выйти на всех устройствах» moves it on and every old session stops working.
    The chat's messages live in a file of their own (webchat/store.py)."""

    __tablename__ = "web_access"

    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    code_hash: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime)

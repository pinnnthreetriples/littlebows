from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class WebAccess(Base):
    """The web version of the bot for one Telegram user (services/web_access.py).

    The code itself is never stored, only its hash and when it was given (`code_at`: a code
    works for a day). `version` is written into every session the
    site hands out: «Выйти на всех устройствах» moves it on and every old session stops working.
    The chat's messages live in a file of their own (webchat/store.py)."""

    __tablename__ = "web_access"

    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    code_hash: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)
    code_at: Mapped[datetime | None] = mapped_column(DateTime)
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime)


class WebGuest(Base):
    """A visitor who opened the web version without Telegram (services/web_guests.py).

    The account lives in `users` under this id until the guest opens the bot in Telegram: then it
    moves to the Telegram account, and `merged_into` tells the site's old session where it went (it
    is never let into that account). No foreign key: the guest's user is gone by then.
    `merged_at`: when it moved (None for the guests moved before it was recorded)."""

    __tablename__ = "web_guests"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    merged_into: Mapped[int | None] = mapped_column(BigInteger, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    merged_at: Mapped[datetime | None] = mapped_column(DateTime)


class SiteOpens(Base):
    """How many browsers opened the site on a shop day (services/site_visits.py): a number and
    nothing else, no address and no trace of who they were."""

    __tablename__ = "site_opens"

    day: Mapped[str] = mapped_column(String(10), primary_key=True)  # 2026-12-12, shop time
    visitors: Mapped[int] = mapped_column(Integer, default=0, server_default="0")

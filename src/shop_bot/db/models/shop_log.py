"""What happened to a player or to the owner's numbers and leaves no other trace with a date."""

from datetime import datetime

from sqlalchemy import JSON, BigInteger, DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class ShopLog(Base):
    """`kind`:

    - «tries»: an admin gave the player `value` tries;
    - «blocked», «back»: the player blocked the bot, came back; «banned», «unbanned»: an admin did;
    - «reminder»: the message of the day's free try went out to the player;
    - «setting»: `data` {key, old, new}; «prize», «tier», «sectors»: the numbers of the games,
      `data` says what was written («prize» with `gone`: deleted)."""

    __tablename__ = "shop_log"
    __table_args__ = (Index("ix_shop_log_kind_created", "kind", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    admin_id: Mapped[int | None] = mapped_column(BigInteger)
    kind: Mapped[str] = mapped_column(String(12))
    value: Mapped[int | None] = mapped_column(Integer)
    data: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

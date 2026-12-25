"""The three chests a «Скидка» sector gives: videos with its percent off, here and now
(services/games/sale.py)."""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class SaleChest(Base):
    """The offer of one play. `order_id` holds the videos still offered: the chests not in
    `taken` (bit n: chest n was bought), in their order; `price_tries` and `unit_tries` are a video's
    tries before and after `percent` off, as they were at the play (None: an offer from before the
    prices in tries). `state`: «held» (nothing bought yet),
    «rest» (some bought one by one, `chest` the last; the others still offered), «done» (the offer
    is over: bought, refused, closed or timed out). `bought` videos were bought for `paid_tries`
    tries in all, `paid_bought` of them bought ones. `price`, `unit` and `paid` are the same in game
    stars, for the offers before the prices in tries; since then `paid` is 0 and the two prices are
    read by nothing (games/video_price.py `in_stars`)."""

    __tablename__ = "sale_chests"

    play_id: Mapped[int] = mapped_column(
        ForeignKey("game_plays.id", ondelete="CASCADE"), primary_key=True, autoincrement=False
    )
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    percent: Mapped[int] = mapped_column(Integer)
    price: Mapped[int] = mapped_column(Integer, default=0)
    unit: Mapped[int] = mapped_column(Integer, default=0)
    price_tries: Mapped[int | None] = mapped_column(Integer, default=None)
    unit_tries: Mapped[int | None] = mapped_column(Integer, default=None)
    order_id: Mapped[int | None] = mapped_column(
        ForeignKey("orders.id", ondelete="SET NULL"), default=None
    )
    state: Mapped[str] = mapped_column(String(8), index=True)
    chest: Mapped[int | None] = mapped_column(Integer, default=None)
    taken: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    bought: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    paid: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    paid_tries: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    paid_bought: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    settled_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)

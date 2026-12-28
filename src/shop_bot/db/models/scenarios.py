"""The newbies' scenarios: the first plays of a new Telegram player go by a fixed list of outcomes
and end with a video (services/games/scenarios.py).

A scenario's `steps` are outcomes in order: «try1» (+1 try), «try3» (+3 tries), «empty», «video».
A run is one player's pass through one scenario: one per user, for good; `step` is how many steps
were played, `finished_at` is set once the last one was, `video_link_id` is the video it gave."""

from datetime import datetime

from sqlalchemy import JSON, BigInteger, Boolean, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

OUTCOMES = ("try1", "try3", "empty", "video")


class NewbieScenario(Base):
    __tablename__ = "newbie_scenarios"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(64))
    steps: Mapped[list] = mapped_column(JSON, default=list)
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class NewbieRun(Base):
    __tablename__ = "newbie_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), unique=True
    )
    scenario_id: Mapped[int] = mapped_column(
        ForeignKey("newbie_scenarios.id", ondelete="CASCADE"), index=True
    )
    step: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    started_at: Mapped[datetime] = mapped_column(DateTime)
    last_play_at: Mapped[datetime] = mapped_column(DateTime)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)
    video_link_id: Mapped[int | None] = mapped_column(
        ForeignKey("video_links.id", ondelete="SET NULL"), default=None
    )
    # When the newbie's offer was made (the personal discount given): None when it was not.
    offer_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)


CHEST_OUTCOMES = ("one", "all", "sell", "late")


class NewbieChest(Base):
    """The three closed chests a newbie gets instead of the scenario's one video
    (services/games/chests.py). The play's order holds the three videos while the newbie chooses;
    chest n is the order's n-th video. `price_tries` is what the two others cost, as it was at the
    play (None: chests from before the prices in tries).
    `outcome`: None while waiting; «one» (some taken: `chest` for free, any other for tries), «all»
    (all three at once), «sell» (no video, one key), «late» (time ran out: the first).
    `taken`: the chests that are the player's (bit n: chest n), for `paid_tries` tries in all,
    `paid_bought` of them bought ones.
    «one» keeps the videos not taken in an order of their own, `rest_order_id`, still offered
    (services/games/chest_rest.py): `rest` «held» meanwhile, «taken» once the last of them was
    bought or «gone» (back to the archive). `price` and
    `paid` are game stars, for the chests before the prices in tries; since then `paid` is 0 and
    `price` is read by nothing (games/video_price.py `in_stars`)."""

    __tablename__ = "newbie_chests"

    play_id: Mapped[int] = mapped_column(
        ForeignKey("game_plays.id", ondelete="CASCADE"), primary_key=True, autoincrement=False
    )
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    price: Mapped[int] = mapped_column(Integer, default=0)
    price_tries: Mapped[int | None] = mapped_column(Integer, default=None)
    outcome: Mapped[str | None] = mapped_column(String(8), default=None)
    chest: Mapped[int | None] = mapped_column(Integer, default=None)
    paid: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    paid_tries: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    paid_bought: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    settled_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)
    rest_order_id: Mapped[int | None] = mapped_column(
        ForeignKey("orders.id", ondelete="SET NULL"), default=None
    )
    rest: Mapped[str | None] = mapped_column(String(8), default=None, index=True)
    taken: Mapped[int] = mapped_column(Integer, default=0, server_default="0")

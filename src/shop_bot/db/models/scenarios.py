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

from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class Game(Base):
    """One of the games ("wheel", "mines", "reels"). A row of any other kind is a game that is gone:
    it stays, closed, only for the plays that name it (repos/games.py POOL_KINDS)."""

    __tablename__ = "games"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(8), unique=True)
    title: Mapped[str] = mapped_column(String(64))
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    sort: Mapped[int] = mapped_column(Integer, default=0)


class GameTier(Base):
    """A prize pool of a game. Every try costs the same, so a game plays from one pool (its first
    tier); the bot's admin edits that one."""

    __tablename__ = "game_tiers"

    id: Mapped[int] = mapped_column(primary_key=True)
    game_id: Mapped[int] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"))
    level: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(32))
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)


def _weight_of(context: Any) -> int:
    """A prize made without a weight for bought tries draws with its usual weight."""
    return int(context.get_current_parameters().get("weight") or 0)


class GamePrize(Base):
    """A prize (a wheel sector): a number of videos, or a number of tries, or a discount on regular
    videos (`discount_pct`) — never two of them — or none (`empty`). A discount comes as three
    chests with the percent off, here and now (services/games/sale.py), or, with `coupon`, as a
    24-hour coupon on the videos section (services/game_discount.py).
    `weight` draws it for the day's free try and won tries (and is the chance the players see),
    `paid_weight` for a bought try (0: never with a bought try); see services/games/policy.py.
    `title` is the owner's own Russian name (None: «Пусто» / «N видео» / «🎟 Попытка»), `titles`
    its translations by language code."""

    __tablename__ = "game_prizes"

    id: Mapped[int] = mapped_column(primary_key=True)
    tier_id: Mapped[int] = mapped_column(ForeignKey("game_tiers.id", ondelete="CASCADE"))
    videos_count: Mapped[int] = mapped_column(Integer, default=1, server_default="1")  # 0: none
    tries_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")  # 0: none
    discount_pct: Mapped[int] = mapped_column(Integer, default=0, server_default="0")  # 0: none
    coupon: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    weight: Mapped[int] = mapped_column(Integer, default=1)
    paid_weight: Mapped[int] = mapped_column(Integer, default=_weight_of, server_default="0")
    title: Mapped[str | None] = mapped_column(String(64), default=None)
    titles: Mapped[dict] = mapped_column(JSON, default=dict)

    @property
    def empty(self) -> bool:
        """«Пусто»: the prize gives nothing. THE test of it: a discount is not an empty prize."""
        return not (self.videos_count or self.tries_count or self.discount_pct)


PLAY_SOURCES = ("free", "bonus", "bought")


def _source_of(context: Any) -> str:
    """A play recorded without its source: the day's free try, else a won one."""
    return "free" if context.get_current_parameters().get("free") else "bonus"


class GamePlay(Base):
    """One play. `request_id` makes a retried request return the same play. A free play carries
    `day` (the shop-time date whose free try it used); a user has one free
    play a day whatever the game (play.py), any other play has no day (nor has a site guest's free
    play when the account they moved into had one of that game and day: web_guests.py). `source` is
    the try it spent: «free» (the day's), «bonus» (won or gifted) or «bought». `capped` lists the
    hidden limits that took prizes out of its draw (services/games/policy.py), comma-separated;
    only the owner sees it. `streak_tries` are the bonus tries the daily streak gave with this free
    play (services/games/streak.py); they are not a prize, so `tries_count` does not hold them.
    `streak_gift` is what the streak gave («try», «key», «coupon», «stars»; empty: nothing),
    `streak_amount` how much of it.
    What was won is kept as it was then: `videos_count`, `tries_count`, `discount_pct` (with
    `coupon`) and the prize's own name (`prize_title`, `prize_titles`), so editing or deleting the
    prize later never renames it."""

    __tablename__ = "game_plays"
    __table_args__ = (
        Index("uq_game_plays_free_day", "user_id", "game_id", "day", unique=True),
        Index("ix_game_plays_user_day", "user_id", "day"),
        Index("ix_game_plays_user_created", "user_id", "created_at"),
        Index("ix_game_plays_created", "created_at"),
        # The decks still waiting for the choice, as the background tick looks for expired ones.
        Index("ix_game_plays_open_holds", "held_at", sqlite_where=text("deck_sold IS NULL")),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    game_id: Mapped[int] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"))
    tier_id: Mapped[int | None] = mapped_column(ForeignKey("game_tiers.id", ondelete="SET NULL"))
    prize_id: Mapped[int | None] = mapped_column(Integer)  # the prize drawn; may be deleted since
    videos_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    tries_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    discount_pct: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    coupon: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    streak_tries: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    streak_gift: Mapped[str] = mapped_column(String(8), default="", server_default="")
    streak_amount: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    prize_title: Mapped[str | None] = mapped_column(String(64), default=None)
    prize_titles: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"))
    free: Mapped[bool] = mapped_column(Boolean)
    source: Mapped[str] = mapped_column(String(8), default=_source_of, server_default="bonus")
    day: Mapped[str | None] = mapped_column(String(10))
    request_id: Mapped[str] = mapped_column(String(64), unique=True)
    result: Mapped[dict] = mapped_column(
        JSON, default=dict
    )  # animation parameters: roll.py, sapper.py
    capped: Mapped[str] = mapped_column(String(64), default="", server_default="")
    # The newbie's scenario run this play was a step of (services/games/scenarios.py); None: an
    # ordinary play. Such a play is outside the player's hidden limits.
    scenario_run_id: Mapped[int | None] = mapped_column(
        ForeignKey("newbie_runs.id", ondelete="SET NULL"), default=None
    )
    # Played on the site (the web version's games session), not in Telegram.
    site: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    # A deck play (services/games/deck.py): its videos wait for the player's choice of «Продать» /
    # «Оставить» from `held_at` (UTC) on; `deck_sold` and `deck_kept` are the choice, None while
    # none is made (a hold nobody answered is delivered in full, with 0 sold).
    held_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)
    deck_sold: Mapped[int | None] = mapped_column(Integer, default=None)
    deck_kept: Mapped[int | None] = mapped_column(Integer, default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

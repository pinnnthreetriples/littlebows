"""«Барабаны» (the game of kind `reels`, services/games/reels/): its own prizes and its spins.

The other games draw from one shared pool (`game_prizes`); this one never does, and nothing of the
pool's editor, limits or weekly correction reads these tables."""

from datetime import datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

KIND = "reels"  # its row of `games`
EMPTY = "empty"  # the kind of «no win»


class ReelPrize(Base):
    """One prize and the line of symbols that shows it. `kind` names who gives it (reels/givers.py)
    and `amount` how much: stars, videos, tries, a percent; «empty» is no win, with no symbol.
    `symbol` stands `length` (3 or 4) in a row, in `rows` (1 or 2) rows of the 4×4 field.
    `weight` draws it for the day's free try and won ones, `paid_weight` for a bought one (0:
    never)."""

    __tablename__ = "reel_prizes"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(16))
    amount: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    symbol: Mapped[str | None] = mapped_column(String(16), default=None)
    length: Mapped[int] = mapped_column(Integer, default=3, server_default="3")
    rows: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    weight: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    paid_weight: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class ReelConfig(Base):
    """What the game was set to when a spin was made (services/games/reels/snapshot.py): the prizes
    with their weights, the limits, the price of a try in stars and what a key of the secret room won
    on average. Never changed once written; `digest` finds the same settings again."""

    __tablename__ = "reel_configs"

    id: Mapped[int] = mapped_column(primary_key=True)
    digest: Mapped[str] = mapped_column(String(64), unique=True)
    price: Mapped[int] = mapped_column(Integer)
    key_stars: Mapped[float] = mapped_column(Float)
    prizes: Mapped[list] = mapped_column(JSON)
    settings: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class ReelRefusal(Base):
    """How many spins were refused on a `day` (shop time) for a `reason` (webapp/api_reels.py): a
    refused spin spends nothing and leaves no other trace."""

    __tablename__ = "reel_refusals"

    day: Mapped[str] = mapped_column(String(10), primary_key=True)
    reason: Mapped[str] = mapped_column(String(16), primary_key=True)
    count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class ReelSpin(Base):
    """What a play of «Барабаны» drew. The play itself (the try spent, the videos, the tries, the
    discount) is a `game_plays` row like any game's, so the decks, the chests, the history and the
    wagering know it. Here is what only this game has: the prize as it was then (`kind`, `amount`;
    an edit of the prize later changes no spin made) and the `grid` shown: 4 rows of 4 symbols."""

    __tablename__ = "reel_spins"
    __table_args__ = (
        Index("ix_reel_spins_created", "created_at"),
        # all that the fund adds up (repos/reels.py `money`), so the rows themselves are not read
        Index("ix_reel_spins_fund", "source", "admin", "kind", "amount", "cost", "returned"),
    )

    play_id: Mapped[int] = mapped_column(
        ForeignKey("game_plays.id", ondelete="CASCADE"), primary_key=True, autoincrement=False
    )
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    source: Mapped[str] = mapped_column(String(8))  # the kind of try, as on the play
    prize_id: Mapped[int | None] = mapped_column(Integer)  # may be deleted since
    kind: Mapped[str] = mapped_column(String(16))
    amount: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # The try's share of the stars paid with money for its pack: 0 for a free or won try, for a bought
    # one that was itself won or bought from the account, and once the pack was refunded. What the big
    # prizes may be paid from (reels/fund.py).
    cost: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # The same share of a pack bought from the account: won stars that came back to the game. They fill
    # the fund like paid ones, but are no money: the owner's reports of it leave them out.
    returned: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Its videos nobody chose about in time: neither the player's nor sold (games/deck.py).
    burned: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # The videos went to the chat because nobody chose in time, not because the player kept them.
    late: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    config_id: Mapped[int | None] = mapped_column(
        ForeignKey("reel_configs.id", ondelete="SET NULL"), default=None
    )
    # The prizes this try had a chance of but could not draw: {prize id: why} (reels/shut.py).
    shut: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")
    admin: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    # «Лови шестерёнки» (reels/gears.py). `offers`: a round was offered after this spin. `round_of`:
    # the spin whose round this one used, each only once; `gears`: how many the player caught in it;
    # `added`: they brought the prize.
    offers: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    round_of: Mapped[int | None] = mapped_column(Integer, default=None, unique=True)
    gears: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    added: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    grid: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class ReelFund(Base):
    """One reporting row maintained by SQLite, including refunds. Draws still use the ledger."""

    __tablename__ = "reel_fund"

    id: Mapped[int] = mapped_column(primary_key=True)
    spent: Mapped[int] = mapped_column(Integer)
    won: Mapped[int] = mapped_column(Integer)

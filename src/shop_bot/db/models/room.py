from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Index, Integer, String, func, text
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base

MOVE_KINDS = (
    *("topup", "spin", "tries", "win", "reelwin", "chests", "withdraw", "wd_back", "refund"),
    "streak",
)
KEY, BOUGHT, BONUS = "key", "bought", "bonus"  # what a TryKeyMove counts
TRY_KEY_KINDS = (
    *("opening", "buy", "play", "prize", "streak", "chest", "deck", "room", "admin"),
    *("refund", "guest", "stars", "video"),
)


class RoomSpin(Base):
    """One spin of the secret room's star wheel (services/games/room.py). `request_id` makes a
    retried request return the same spin; `prize_id` is the sector (`room_sectors.id`) it stopped
    on and `stars` what it paid then: an edit of the wheel later does not change a spin made.
    For the owner's statistics (services/games/record.py): `config_id` is what the wheel was set to
    (None: a spin from before the record), `limited` that the big sectors were closed to the player,
    `admin` that it was an admin's."""

    __tablename__ = "room_spins"
    __table_args__ = (Index("ix_room_spins_created", "created_at"),)  # the winners' feed's window

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    request_id: Mapped[str] = mapped_column(String(64), unique=True)
    prize_id: Mapped[int] = mapped_column(Integer)
    stars: Mapped[int] = mapped_column(Integer)
    config_id: Mapped[int | None] = mapped_column(ForeignKey("game_configs.id"), default=None)
    limited: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    admin: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class RoomSector(Base):
    """A sector of the secret room's star wheel. The wheel has 4 to 12 of them; `id` is the
    sector's place on the wheel (1..N, no gaps). The owner edits `stars` (0: «пусто»), `weight` (the chance is weight / sum of weights)."""

    __tablename__ = "room_sectors"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    stars: Mapped[int] = mapped_column(Integer)
    weight: Mapped[int] = mapped_column(Integer)


class StarMove(Base):
    """The ledger of `users.game_stars`: every change of the balance has exactly one row, written
    in the same transaction. `kind`: «topup» (bought with Telegram Stars; ref = the invoice),
    «spin» (paid for a play, negative; ref = the play), «tries» (a pack of tries bought from the
    account, negative; ref = how many tries, games/tries_for_stars.py), «win» (won on the room's wheel; ref = the
    room spin), «reelwin» (won in «Барабаны»; ref = the play), «chests» (the newbie's «open all»,
    negative; ref = the play, games/chests.py), «withdraw» (all the stars that can be taken out,
    negative; no ref: the payout is found by its player and time, services/games/withdraw.py),
    «streak» (a gift for days in a row; ref = the play,
    services/games/streak.py). «win», «reelwin», «streak» and «withdraw» are moves of the stars
    that can be taken out (`users.game_stars_out`) alone; «topup» adds stars to play with; a
    spend takes those first (repos/wallet.py)."""

    __tablename__ = "star_moves"
    __table_args__ = (
        Index("ix_star_moves_user_id_id", "user_id", "id"),
        Index("ix_topups", "user_id", "ref", "amount", sqlite_where=text("kind = 'topup'")),
        Index("uq_star_moves_request_id", "request_id", unique=True),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    amount: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String(8))
    ref: Mapped[int | None] = mapped_column(Integer)
    # The page's request the move answers («tries»): the same one again takes nothing more.
    request_id: Mapped[str | None] = mapped_column(String(64), default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class TryKeyMove(Base):
    """The ledger of the keys and tries: every change of `users.game_keys` (`what` «key»),
    `users.game_tries` («bought») and `users.bonus_tries` («bonus») has exactly one row, written in
    the same transaction. `kind`: «opening» (the balance on the day the ledger began), «buy» (ref =
    the invoice), «play» (a try spent; ref = the play), «prize» (won in a play), «streak» (a gift
    for days in a row), «chest» and «deck» (keys for videos sold), each with ref = the play, «room»
    (a key spent; ref = the room spin), «admin» (a gift, no ref), «refund» (taken back; ref = the
    invoice), «guest» (the won tries of a site guest that do not come along, negative, no ref:
    services/web_guests.py), «stars» (a pack bought with the game stars; ref = the star move),
    «video» (tries paid for videos of a play's chests; ref = the play)."""

    __tablename__ = "try_key_moves"
    __table_args__ = (Index("ix_try_key_moves_user_id_id", "user_id", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    what: Mapped[str] = mapped_column(String(8))
    amount: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String(8))
    ref: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class Payout(Base):
    """Stars a player withdrew (services/games/withdraw.py), to be sent to them by hand until the
    sending is automatic (services/games/pay_out.py). `status`: «new» (waits for the owner), «sent»,
    «rejected» (`sent_at` is then the time of it). `request_id` makes a retried request return the
    same payout. `notified_at`: when the player was told that the stars were sent, or that those of
    a rejected one are back; one with nothing to tell (no stars returned) has it from the start.
    `held_at`: when a refund of the player's payment stopped a «new» one (services/stars_refund.py):
    it is rejected, or «sent» when its stars had left before the refund came."""

    __tablename__ = "payouts"
    __table_args__ = (Index("ix_payouts_status_id", "status", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="CASCADE"))
    amount: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(8), default="new", server_default="new")
    request_id: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    sent_at: Mapped[datetime | None] = mapped_column(DateTime)
    notified_at: Mapped[datetime | None] = mapped_column(DateTime)
    held_at: Mapped[datetime | None] = mapped_column(DateTime)
    # Values under the withdrawal lock. Older requests have only the two ledgers.
    stars_left: Mapped[int | None] = mapped_column(Integer)
    tries_left: Mapped[int | None] = mapped_column(Integer)
    deposited: Mapped[int | None] = mapped_column(Integer)
    try_move_id: Mapped[int | None] = mapped_column(Integer)

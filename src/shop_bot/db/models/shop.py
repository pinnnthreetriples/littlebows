from datetime import datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        Index("ix_users_withdraw_started_at", "withdraw_started_at"),
        Index("ix_users_stars_out", "game_stars_out", "id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    username: Mapped[str | None] = mapped_column(String(64))
    first_name: Mapped[str] = mapped_column(String(128), default="")
    source: Mapped[str | None] = mapped_column(String(64))
    promo_code: Mapped[str | None] = mapped_column(String(32))
    blocked: Mapped[bool] = mapped_column(Boolean, default=False)  # the user blocked the bot
    # An admin blocked the user: no bot, no games (middlewares/context.py, webapp/middleware.py).
    banned: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    lang: Mapped[str | None] = mapped_column(String(8))  # None until the user picks one
    # Game tries not played yet, usable in any game after the day's free try: `bonus_tries` were
    # won as a prize or gifted by an admin and are spent first, `game_tries` were bought. The
    # player sees one balance (`tries_balance`). Every change of the two and of the keys has a row
    # in `try_key_moves` (db/models/room.py).
    bonus_tries: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    game_tries: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # How many of `game_tries` were bought from the account of won stars and what was paid for these
    # (services/games/tries_for_stars.py). They are spent last (repos/users.py), and a spin of
    # «Барабаны» keeps the stars of the one it took (`ReelSpin.returned`).
    account_tries: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    account_stars: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # The secret room (services/games/room.py): a key per sold prize video pays for one spin of
    # its star wheel; the stars are the player's in-game wallet, every change of it has a row in
    # `star_moves` (db/models/room.py).
    game_keys: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    game_stars: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Two accounts in that wallet (the owner, 2026-12-19: «то, что пополнил человек, нельзя вывести,
    # можно только то, что выиграл»): `game_stars_out` of the `game_stars` were won or given and can
    # be taken out or buy tries, the rest (bought, or given by the older rule) is only to play with.
    # Never above `game_stars`; a purchase spends the stars to play with first (repos/wallet.py).
    game_stars_out: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Legacy columns from the removed 21-day withdrawal window: kept unused (with the index
    # above) so the ORM matches existing Alembic migrations without a destructive DROP COLUMN.
    withdraw_started_at: Mapped[datetime | None] = mapped_column(DateTime)
    withdraw_seen: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    withdraw_notified: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    # «🍀 Бесплатная попытка снова доступна»: wanted by the user, and the shop-time date of the
    # last one sent (at most one a day).
    luck_reminder: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1")
    luck_reminded_on: Mapped[str | None] = mapped_column(String(10))
    # The welcome after the first language pick was shown (once in the account's life).
    welcomed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    @property
    def tries_balance(self) -> int:
        """The tries the player sees: won or gifted plus bought."""
        return (self.bonus_tries or 0) + (self.game_tries or 0)


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # What the order is called: «🎬 Видео ×3»; `content` holds the links it handed out.
    product_name: Mapped[str] = mapped_column(String(64))
    price_cents: Mapped[int] = mapped_column(Integer)
    discount_cents: Mapped[int] = mapped_column(Integer, default=0)
    total_cents: Mapped[int] = mapped_column(Integer)
    promo_code: Mapped[str | None] = mapped_column(String(32))
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    content: Mapped[str] = mapped_column(Text, default="")
    # Where the order came from: "video" (videos from «🎬 Купить видео») or "game" (a game
    # prize); "shop" is what an order made by hand gets.
    source: Mapped[str] = mapped_column(String(8), default="shop", server_default="shop")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    # When the player was told of a game's prize or an admin's gift (services/games/deliver.py);
    # a purchase has this on its invoice.
    notified_at: Mapped[datetime | None] = mapped_column(DateTime)


class StarsPayment(Base):
    """Every successful Telegram Stars payment, saved before anything is done with it.

    status: "new" (to be settled; the background job retries it), "credited" (settled: invoice_id
    is the invoice it paid), "manual" (could not be matched to an invoice: the admins deal with
    it), "refunded" (Telegram took it back; without a payer when the refund came first)."""

    __tablename__ = "stars_payments"
    __table_args__ = (Index("ix_stars_payments_status", "status"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    charge_id: Mapped[str] = mapped_column(String(255), unique=True)
    payer_id: Mapped[int | None] = mapped_column(BigInteger)  # from the update, never the payload
    payload: Mapped[str] = mapped_column(String(255))
    currency: Mapped[str] = mapped_column(String(8))
    total_amount: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), default="new")
    invoice_id: Mapped[int | None] = mapped_column(ForeignKey("invoices.id", ondelete="SET NULL"))
    refunded_at: Mapped[datetime | None] = mapped_column(DateTime)
    received_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class PromoCode(Base):
    """A percent off one purchase (services/promo.py). Made by an admin, or personal: issued by an
    automatic notification (`owner_id`), one use, ending to the minute.

    `scopes` lists the kinds of goods it works for (payables' kind keys); `max_uses` and `per_user`
    are limits, None meaning unlimited. `uses` counts paid purchases only; `expires_at` is UTC."""

    __tablename__ = "promo_codes"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    percent: Mapped[int] = mapped_column(Integer)
    scopes: Mapped[list[str]] = mapped_column(JSON, default=list)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime)
    max_uses: Mapped[int | None] = mapped_column(Integer)
    per_user: Mapped[int | None] = mapped_column(Integer)
    uses: Mapped[int] = mapped_column(Integer, default=0)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    owner_id: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class PromoUse(Base):
    """One paid purchase made with a promo code: the "who used it" list and the per-user limit."""

    __tablename__ = "promo_uses"

    id: Mapped[int] = mapped_column(primary_key=True)
    promo_id: Mapped[int] = mapped_column(
        ForeignKey("promo_codes.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    # Unique: a payment uses a code once (NULLs do not collide).
    invoice_id: Mapped[int | None] = mapped_column(
        ForeignKey("invoices.id", ondelete="SET NULL"), unique=True
    )
    used_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

"""An isolated, seeded SQLite database per trace. The real AsyncSession delegates to a
single-threaded SQLite connection so thousands of tiny reads need no worker thread hops."""

import sqlite3
from asyncio import Runner
from contextlib import closing, contextmanager
from datetime import datetime
from pathlib import Path

from aiogram.types import RefundedPayment
from sqlalchemy import create_engine, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.content import Setting
from shop_bot.db.models.games import Game, GamePrize
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil
from shop_bot.services.games import new_game, room, sapper, tries
from shop_bot.services.games.reels import fund, gears, terms
from shop_bot.services.payables import own_price
from tests.reels_setup import USER, prize, setup
from tests.video_stock import stock

NOW = datetime(2030, 1, 2, 12)
MINIMUM, WAGER = 10, 2
BIG, PCT = 15, 70
TOP = 200
SECTORS = [(1, 5, 1), (2, 250, 1)]


async def prepare(uow: Uow) -> dict[str, int]:
    await setup(uow, prize("empty", 0, 8, 8), prize("stars", 3, 3, 3), prize("stars", BIG, 5, 5))
    for key in (
        terms.SWITCH,
        gears.SWITCH,
        new_game.SWITCH,
        sapper.SWITCH,
        "withdraw_require_deposit",
        "tries_account_enabled",
    ):
        await uow.settings.set(key, "1")
    for key, n in [
        ("game_try_price_stars", 25),
        ("game_try_price_cents", 50),
        (fund.BIG_STARS, BIG),
        (fund.FUND_PCT, PCT),
        ("withdraw_min", MINIMUM),
        ("withdraw_wager_x", WAGER),
        (room.TOP_DEPOSIT, TOP),
        (room.FREE_CAP, 10),
        ("game_week_video_cap", 0),
        ("game_week_video_budget", 0),
    ]:
        await uow.settings.set(key, str(n))
    await uow.wallet.set_sectors([(stars, w) for _, stars, w in SECTORS])
    await uow.wallet.change(USER, 600, "win")
    await uow.users.add_tries(USER, 1, bonus=True, kind="admin")
    await stock(uow, [f"https://mega.nz/{n}" for n in range(11, 41)])
    # Two videos make a deck, bypassing the one-video chest. Sell both for keys.
    await uow.session.execute(update(GamePrize).values(weight=0, paid_weight=0))
    await uow.session.execute(
        update(GamePrize).where(GamePrize.videos_count == 2).values(weight=1, paid_weight=1)
    )
    await uow.session.execute(update(Game).values(enabled=True))
    await uow.commit()
    return {kind: (await uow.games.game_by_kind(kind)).id for kind in ("wheel", "mines")}


def game_session(conn):
    session = AsyncSession(expire_on_commit=False)
    session.sync_session.bind = conn
    # Keep immutable settings in the identity map across the trace's many Session.get calls.
    session.info["settings"] = list(session.sync_session.scalars(select(Setting)))
    return session


@contextmanager
def database(seeded: Path):
    engine = create_engine("sqlite://")
    try:
        with (
            engine.connect() as conn,
            Runner() as loop,
            closing(sqlite3.connect(":memory:")) as base,
        ):
            raw = conn.connection.driver_connection
            with closing(sqlite3.connect(seeded)) as src:
                src.backup(raw)
            raw.execute("PRAGMA foreign_keys=ON")
            session = game_session(conn)
            try:
                games = loop.run(prepare(Uow(session)))
            finally:
                loop.run(session.close())
            raw.backup(base)
            yield conn, base, loop, games
    finally:
        engine.dispose()


async def purchase(uow: Uow, n: int, method: str) -> tuple[int, RefundedPayment | None]:
    """Start at a confirmed provider payment. Deliver through the production invoice claim."""
    price = own_price(await tries.quote(uow, n))
    invoice = await uow.invoices.add(
        Invoice(
            user_id=USER,
            kind=tries.KEY,
            item=n,
            method=method,
            stars=price.stars,
            cents=price.cents,
            discount_pct=price.percent,
        )
    )
    iid = invoice.id
    charge = f"charge-{iid}" if method == "stars" else None
    refund = None
    if charge:
        fields = dict(currency="XTR", total_amount=price.stars)
        await uow.stars_payments.add(
            StarsPayment(
                invoice_id=iid,
                charge_id=charge,
                payer_id=USER,
                status="credited",
                payload=f"inv-{iid}",
                **fields,
            )
        )
        refund = RefundedPayment(
            telegram_payment_charge_id=charge, invoice_payload=f"inv-{iid}", **fields
        )
    assert await fulfil.mark_paid(uow, iid, charge)
    await uow.commit()
    assert await fulfil.deliver(uow, iid) is not None
    return price.stars, refund


def snapshot(db: sqlite3.Connection) -> tuple:
    """Rows, including statuses and individual spin costs, so offsetting changes are visible."""
    return tuple(
        tuple(db.execute(sql))
        for sql in (
            "SELECT game_stars,game_stars_out,game_tries,bonus_tries,game_keys,account_stars,account_tries FROM users",
            "SELECT * FROM star_moves",
            "SELECT * FROM try_key_moves",
            "SELECT * FROM payouts",
            "SELECT * FROM game_plays",
            "SELECT * FROM room_spins",
            "SELECT * FROM reel_spins",
            "SELECT * FROM invoices",
            "SELECT * FROM stars_payments",
        )
    )


def check_ledgers(db: sqlite3.Connection) -> int:
    stars, out, tries_left, bonus, keys = db.execute(
        "SELECT game_stars,game_stars_out,game_tries,bonus_tries,game_keys FROM users WHERE id=?",
        (USER,),
    ).fetchone()
    assert min(stars, out, tries_left, bonus, keys) >= 0
    # No play-only top-ups in these traces. Every star credited is withdrawable.
    assert stars == out == db.execute("SELECT sum(amount) FROM star_moves").fetchone()[0]
    moved = dict(db.execute("SELECT what,sum(amount) FROM try_key_moves GROUP BY what"))
    assert (tries_left, bonus, keys) == tuple(moved.get(k, 0) for k in ("bought", "bonus", "key"))
    spent, won = db.execute("""SELECT coalesce(sum(cost+returned),0),
        coalesce(sum(amount) FILTER (WHERE kind='stars'),0)
        FROM reel_spins WHERE source='bought' AND admin=0""").fetchone()
    return spent * PCT // 100 - won

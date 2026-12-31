"""A shop with «Барабаны» set up, for the tests of its spins and givers."""

from datetime import UTC, datetime
from random import Random

from sqlalchemy import delete, func, select

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.reels import ReelPrize, ReelSpin
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import Order, User
from shop_bot.repos.uow import Uow
from shop_bot.services.games.reels.fund import BIG_STARS
from shop_bot.services.games.reels.limits import KEYS as LIMIT_KEYS
from shop_bot.services.games.reels.snapshot import config_of
from shop_bot.services.games.reels.spin import SpinResult, spin
from tests.video_stock import stock

NEARLY_SURE = 10**9  # against a win of weight 1
NOW = datetime(2026, 11, 6, 12, 0)
USER = 91
LINKS = [f"https://mega.nz/{n}" for n in range(1, 11)]


def prize(kind: str, amount: int = 1, weight: int = 1, paid_weight: int = 1) -> ReelPrize:
    symbol = None if kind == "empty" else "s1"
    return ReelPrize(
        kind=kind, amount=amount, symbol=symbol, weight=weight, paid_weight=paid_weight
    )


def pack(tries: int, stars: int, *, user_id: int = USER, paid_at: datetime | None = NOW) -> Invoice:
    """A pack of tries the player has paid for; the tries themselves are the test's to give."""
    return Invoice(
        user_id=user_id,
        kind="game_tries",
        item=tries,
        method="stars",
        status="delivered",
        cents=0,
        stars=stars,
        paid_at=paid_at,
    )


async def no_prizes(uow: Uow) -> None:
    """Takes away the prizes a new database starts with (services/seed_reels.py)."""
    await uow.session.execute(delete(ReelPrize))


async def setup(
    uow: Uow, *prizes: ReelPrize, links: int = 10, user_id: int = USER, **user: int
) -> None:
    """A player (`user`: columns such as game_tries), `links` videos and exactly these prizes.
    With only empty ones a win that all but never comes joins them: a spin nobody can win is
    refused. The game's caps, the fuse of the big prizes and the daily streak are off: their own
    tests set what they check."""
    if prizes and all(one.kind == "empty" for one in prizes):
        for one in prizes:
            one.weight = one.paid_weight = NEARLY_SURE
        prizes = (*prizes, prize("stars", 1))
    await no_prizes(uow)
    uow.add(User(id=user_id, **user))
    for key in (*LIMIT_KEYS.values(), BIG_STARS):
        await uow.settings.set(key, "0")
    await uow.settings.set("game_streak_bonus_enabled", "0")  # its stars are not counted here
    if links:
        await stock(uow, LINKS[:links])
    for one in prizes:
        uow.add(one)
    await uow.commit()


async def past(
    uow: Uow,
    kind: str = "empty",
    amount: int = 0,
    *,
    cost: int = 0,
    source: str = "bought",
    at: datetime = NOW,
    user_id: int = USER,
    deck: dict[str, int] | None = None,
    **spun: object,
) -> ReelSpin:
    """A spin made before, by the settings as they are now: its play (`deck`: more of its columns)
    and what it drew (`spun`: more of the spin's). UTC."""
    game = await uow.games.game_by_kind("reels")
    assert game is not None
    number = await count(uow, GamePlay)
    play = GamePlay(
        user_id=user_id,
        game_id=game.id,
        free=False,
        source=source,
        request_id=f"past-{number}",
        result={},
        created_at=at,
        **deck or {},
    )
    uow.add(play)
    await uow.flush()
    spin_row = ReelSpin(play_id=play.id, user_id=user_id, kind=kind, amount=amount, cost=cost)
    spin_row.source, spin_row.grid, spin_row.created_at = source, [], at
    spin_row.config_id = await config_of(uow, await uow.reels.prizes.all())
    for name, value in spun.items():
        setattr(spin_row, name, value)
    uow.add(spin_row)
    await uow.commit()
    return spin_row


async def run(uow: Uow, request_id: str, **kwargs: object) -> SpinResult:
    """A spin of USER at NOW; admin unless said otherwise, so the switches do not matter."""
    args: dict = {"tz": UTC, "admin": True} | kwargs
    user_id = args.pop("user_id", USER)
    now = args.pop("now", NOW)
    return await spin(uow, user_id, request_id, now, Random(5), **args)  # noqa: S311


async def player(uow: Uow) -> User:
    user = await uow.users.get(USER)
    assert user is not None
    await uow.refresh(user)
    return user


async def count(uow: Uow, model: type) -> int:
    return int(await uow.session.scalar(select(func.count()).select_from(model)) or 0)


async def written(uow: Uow) -> tuple[int, int, int, int]:
    """Plays, spins, orders and ledger rows: what a refused spin must not leave."""
    return (
        await count(uow, GamePlay),
        await count(uow, ReelSpin),
        await count(uow, Order),
        await count(uow, StarMove),
    )

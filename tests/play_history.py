"""Plays, spins of the secret room and keys of the past, with the record of how they were drawn, for
the tests of the owner's report on the games."""

from datetime import datetime
from itertools import count
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import Game, GamePlay
from shop_bot.db.models.play_draws import GameConfig, PlayDraw
from shop_bot.db.models.room import KEY, RoomSpin, TryKeyMove

_ids = count(1)
PRICE = 20


def prize(
    key: int, videos: int = 0, tries: int = 0, discount: int = 0, *, weight: int = 1, paid: int = 1
) -> dict[str, Any]:
    """A prize as the snapshot of the settings has it (services/games/record.py)."""
    return {
        **{"id": key, "videos": videos, "tries": tries, "discount": discount, "coupon": False},
        **{"weight": weight, "paid_weight": paid},
    }


# A video, a try or nothing: a bought try wins them 1 : 1 : 2.
PRIZES = (prize(1, 1), prize(2, 0, 1), prize(3, weight=2, paid=2))


def pool(*prizes: dict[str, Any], key_stars: float = 40, **settings: str) -> dict[str, Any]:
    known = {"game_try_price_stars": str(PRICE)}
    return {
        "prizes": list(prizes or PRIZES),
        "settings": known | settings,
        "key_stars": key_stars,
    }


def room(*sectors: tuple[int, int, int], cap: int = 0) -> dict[str, Any]:
    """`sectors`: (id, stars, weight)."""
    return {
        "sectors": [list(one) for one in sectors],
        "settings": {"room_top_deposit": "0", "room_free_cap": str(cap)},
    }


async def config(session: AsyncSession, data: dict[str, Any]) -> GameConfig:
    kind = "room" if "sectors" in data else "pool"
    made = GameConfig(kind=kind, digest=f"digest{next(_ids)}", data=data)
    session.add(made)
    await session.flush()
    return made


async def played(
    session: AsyncSession,
    game: Game,
    user_id: int,
    at: datetime,
    by: GameConfig | None,
    prize_id: int = 3,
    *,
    source: str = "bought",
    weights: dict[str, int] | None = None,
    admin: bool = False,
    hats: str | None = None,
    late: bool = False,
    **play: Any,
) -> GamePlay:
    """A play that won the prize `prize_id` of the settings `by`; None: one from before the record."""
    n = next(_ids)
    prizes = {p["id"]: p for p in (by.data if by else pool())["prizes"]}
    won = prizes[prize_id]
    row = GamePlay(
        user_id=user_id,
        game_id=game.id,
        prize_id=prize_id,
        videos_count=won["videos"],
        tries_count=won["tries"],
        discount_pct=won["discount"],
        free=source == "free",
        source=source,
        day=f"day{n}" if source == "free" else None,
        request_id=f"past{n}",
        created_at=at,
        **play,
    )
    session.add(row)
    await session.flush()
    if by is not None:
        paid = "paid_weight" if source == "bought" else "weight"
        usual = {str(p["id"]): p[paid] for p in prizes.values()}
        how = PlayDraw(play_id=row.id, config_id=by.id, weights=weights or usual, admin=admin)
        how.hats, how.late = hats, late
        session.add(how)
        await session.flush()
    return row


async def spun(
    session: AsyncSession,
    user_id: int,
    at: datetime,
    by: GameConfig | None,
    stars: int,
    *,
    limited: bool = False,
    admin: bool = False,
) -> RoomSpin:
    row = RoomSpin(
        user_id=user_id,
        request_id=f"spin{next(_ids)}",
        prize_id=1,
        stars=stars,
        config_id=by.id if by else None,
        limited=limited,
        admin=admin,
        created_at=at,
    )
    session.add(row)
    await session.flush()
    session.add(TryKeyMove(user_id=user_id, what=KEY, amount=-1, kind="room", ref=row.id))
    await session.flush()
    return row


def keys(user_id: int, amount: int, kind: str, ref: int | None = None) -> TryKeyMove:
    return TryKeyMove(user_id=user_id, what=KEY, amount=amount, kind=kind, ref=ref)

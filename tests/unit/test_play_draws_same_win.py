"""The record of the draws (services/games/record.py) decides nothing: with the same settings and
the same random numbers the games give and take exactly the same whether it is written or not."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from random import Random
from typing import Any

import pytest
from sqlalchemy import select

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.payout import PayoutCorrection
from shop_bot.db.models.play_draws import PlayDraw
from shop_bot.db.models.room import RoomSpin, StarMove, TryKeyMove
from shop_bot.db.models.shop import User
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.repos.uow import Uow
from shop_bot.services.games import first_paid, record, room
from shop_bot.services.games.limits import KEYS
from shop_bot.services.games.play import play
from shop_bot.services.games.stoploss import ENABLED, MIN_PLAYS
from tests import db_template
from tests.sapper_on import sapper_on
from tests.video_stock import stock

NOW = datetime(2026, 11, 2, 12, 0)
PLAYERS = (81, 82, 83)
PLAYS = 40  # of each player, on 20 days


async def _shop(uow: Uow) -> list[int]:
    """Everything that moves the odds is on: the limits, the newbies' scenarios, the week's
    correction and the kinder first plays."""
    for n, user_id in enumerate(PLAYERS):
        uow.add(User(id=user_id, first_name="а", game_tries=40, bonus_tries=n, game_keys=9))
    await stock(uow, [f"https://mega.nz/{n}" for n in range(200)])
    for key, value in zip(KEYS.values(), ("3", "2", "9"), strict=True):
        await uow.settings.set(key, value)
    for key, value in ((ENABLED, "1"), (MIN_PLAYS, "2"), (first_paid.PLAYS, "3")):
        await uow.settings.set(key, value)
    await sapper_on(uow)
    games = await uow.games.games()
    for game in games:
        game.enabled = True
    await uow.commit()
    return [game.id for game in games]


async def _all(uow: Uow, model: type, *fields: str) -> list[list[object]]:
    rows = (await uow.session.scalars(select(model).order_by(model.id))).all()
    return [[getattr(row, field) for field in fields] for row in rows]


@asynccontextmanager
async def _database(template: Path) -> AsyncIterator[Uow]:
    file = db_template.copy_of(template)
    engine = make_engine(f"sqlite+aiosqlite:///{file.as_posix()}")
    async with make_sessionmaker(engine)() as session:
        yield Uow(session)
    await engine.dispose()
    file.unlink()


async def _played(uow: Uow) -> dict[str, Any]:
    """What the games gave and took."""
    rng = Random(20261226)  # noqa: S311 (the same numbers each time)
    games = await _shop(uow)
    for n in range(PLAYS * len(PLAYERS)):
        user_id, now = PLAYERS[n % len(PLAYERS)], NOW + timedelta(hours=4 * n)
        user = await uow.users.get(user_id)
        assert user is not None
        await uow.refresh(user)
        free = not await uow.games.has_free_play(user_id, now.strftime("%Y-%m-%d"))
        if free or user.bonus_tries or user.game_tries:
            game_id = games[n % len(games)]
            await play(uow, user_id, game_id, f"play-{n}", now, rng, tz=UTC, deck=bool(n % 2))
        if n % 3 == 0 and user.game_keys:
            await room.spin(uow, user_id, f"spin-{n}", rng)
    return {
        "plays": await _all(
            uow,
            GamePlay,
            *("user_id", "game_id", "prize_id", "videos_count", "tries_count", "discount_pct"),
            *("source", "capped", "result", "streak_gift", "streak_amount", "coupon"),
        ),
        "spins": await _all(uow, RoomSpin, "user_id", "prize_id", "stars"),
        "stars": await _all(uow, StarMove, "user_id", "amount", "kind", "ref"),
        "tries": await _all(uow, TryKeyMove, "user_id", "what", "amount", "kind", "ref"),
        "users": await _all(uow, User, "game_stars", "game_stars_out", "game_tries", "game_keys"),
        "weeks": await _all(uow, PayoutCorrection, "plays", "spent", "paid_out", "factor"),
        "next": rng.random(),  # not one random number more, nor one fewer
    }


async def test_the_games_give_and_take_the_same(
    db_templates: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    async with _database(db_templates[1]) as uow:
        made = await _played(uow)
        draws = (await uow.session.scalars(select(PlayDraw))).all()
    # the run is a real one: every kind of try, a limit that fired, a week that was corrected
    assert {row[6] for row in made["plays"]} == {"free", "bonus", "bought"}
    assert len(draws) == len(made["plays"]) and made["spins"]
    assert any(row[7] for row in made["plays"]) and any(row[3] != 1 for row in made["weeks"])

    async def nothing(*_args: object) -> None:
        return None

    monkeypatch.setattr(record, "drawn", nothing)
    monkeypatch.setattr(record, "room_config", nothing)
    async with _database(db_templates[1]) as uow:
        assert await _played(uow) == made
        assert (await uow.session.scalars(select(PlayDraw))).all() == []

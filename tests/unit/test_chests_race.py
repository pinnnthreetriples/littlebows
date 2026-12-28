"""The newbie's chests settle once however many taps arrive at the same moment (`filedb`:
the production engine with the demo catalog)."""

import asyncio
from datetime import UTC

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import chests
from shop_bot.services.games.play import play
from shop_bot.services.lifetime import utc_now
from tests.unit.starter_game_fakes import reset_locks
from tests.webapp.chest_helpers import TWO, newbie
from tests.webapp.conftest import PLAYER


@pytest.fixture(autouse=True)
def chests_on(monkeypatch: pytest.MonkeyPatch) -> None:
    reset_locks(monkeypatch)


async def _chests(maker: async_sessionmaker, tries: int) -> int:
    """The newbie plays to the chests; returns the play's id."""
    game_id, _ = await newbie(maker)
    play_id = 0
    for n in range(3):
        async with maker() as session:
            result = await play(
                Uow(session), PLAYER, game_id, f"race-{n}", utc_now(), tz=UTC, deck=True
            )
            play_id = result.play_id
    async with maker() as session:
        user = await session.get(User, PLAYER)
        assert user is not None
        user.bonus_tries, user.game_tries = 0, tries
        await session.commit()
    return play_id


async def _tap(maker: async_sessionmaker, play_id: int, action: str, picked: list[int]) -> object:
    async with maker() as session:
        try:
            return await chests.choose(
                Uow(session), PLAYER, play_id, action, picked, TWO, utc_now()
            )
        except Notice as notice:
            return notice


async def test_two_taps_on_open_all_charge_once(filedb: async_sessionmaker) -> None:
    play_id = await _chests(filedb, 15)
    results = await asyncio.gather(*(_tap(filedb, play_id, "all", []) for _ in range(2)))
    assert sorted(fresh for _, fresh in results) == [False, True]  # type: ignore[misc]
    async with filedb() as session:
        user = await session.get(User, PLAYER)
    assert user is not None and user.tries_balance == 15 - TWO


async def test_open_one_and_sell_at_once_settle_one_of_them(filedb: async_sessionmaker) -> None:
    play_id = await _chests(filedb, 0)
    results = await asyncio.gather(
        _tap(filedb, play_id, "one", [2]), _tap(filedb, play_id, "sell", [])
    )
    outcomes = {answer["outcome"] for answer, _ in results}  # type: ignore[misc]
    assert len(outcomes) == 1
    async with filedb() as session:
        user = await session.get(User, PLAYER)
    assert user is not None and user.game_keys == (1 if outcomes == {"sell"} else 0)

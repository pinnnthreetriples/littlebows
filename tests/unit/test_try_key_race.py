"""The last tries and keys taken at once without the player's lock, which plays and spins take first:
the conditional statements alone never spend one twice, and each one spent has its row."""

import asyncio

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.room import BONUS, BOUGHT, KEY
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow

PLAYER, HAD, CALLS = 1, 3, 8


@pytest.mark.parametrize("what", [KEY, BOUGHT, BONUS])
async def test_as_many_are_spent_as_there_were(filedb: async_sessionmaker, what: str) -> None:
    async with filedb() as session:
        uow = Uow(session)
        uow.add(User(id=PLAYER))
        await uow.flush()
        if what == KEY:
            await uow.wallet.add_keys(PLAYER, HAD, kind="deck")
        else:
            await uow.users.add_tries(PLAYER, HAD, bonus=what == BONUS, kind="admin")
        await uow.commit()

    async def spend() -> bool:
        async with filedb() as session:
            uow = Uow(session)
            if what == KEY:
                move = await uow.wallet.take_key(PLAYER, kind="room")
            else:
                move = await uow.users.take_try(PLAYER, what, kind="play")
            await uow.commit()
            return move is not None

    assert sum(await asyncio.gather(*(spend() for _ in range(CALLS)))) == HAD
    async with filedb() as session:
        uow = Uow(session)
        user = await uow.users.get(PLAYER)
        assert user is not None and (user.game_keys, user.tries_balance) == (0, 0)
        assert await uow.wallet.try_key_moves.count(PLAYER) == 1 + HAD
        assert await uow.wallet.try_key_moves.off_ledger() == []

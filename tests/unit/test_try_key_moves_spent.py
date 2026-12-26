"""The ledger's rows of tries bought with the game stars and of tries paid for videos."""

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.room import BONUS, BOUGHT, StarMove
from shop_bot.repos.uow import Uow
from shop_bot.services.games import chests, tries_for_stars
from shop_bot.services.games.spend import NoTries, PriceChanged
from shop_bot.services.games.video_price import PriceMoved
from tests.unit.test_games_play import NOW, USER
from tests.unit.test_try_key_moves import ONE_VIDEO, _balances, _game, _play, _rows, own_locks

__all__ = ["own_locks"]  # the fixture runs here too


async def _give(maker: async_sessionmaker, what: str, count: int) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.users.add_tries(USER, count, bonus=what == BONUS, kind="admin")
        await uow.commit()


async def _open_all(maker: async_sessionmaker, play_id: int, shown: int) -> None:
    async with maker() as session:
        await chests.choose(Uow(session), USER, play_id, "all", None, shown, NOW)


async def test_a_pack_for_the_stars_names_the_star_move(filedb: async_sessionmaker) -> None:
    await _game(filedb)
    async with filedb() as session:
        uow = Uow(session)
        await uow.wallet.change(USER, 200, "topup")
        await uow.commit()
    for shown in (121, 122, 122):  # another price, the purchase, the same request again
        async with filedb() as session:
            if shown == 121:
                with pytest.raises(PriceChanged):
                    await tries_for_stars.buy(Uow(session), USER, 5, shown, "request-1")
            else:
                await tries_for_stars.buy(Uow(session), USER, 5, shown, "request-1")
    async with filedb() as session:
        paid = await session.scalar(select(StarMove.id).where(StarMove.kind == "tries"))
    assert await _rows(filedb) == [(BOUGHT, 5, "stars", paid)]


async def test_videos_of_chests_take_won_tries_then_bought_ones(filedb: async_sessionmaker) -> None:
    game_id = await _game(filedb)
    won = await _play(filedb, game_id, "one", ONE_VIDEO)
    await _give(filedb, BONUS, 2)
    await _give(filedb, BOUGHT, 3)
    given = [(BONUS, 2, "admin", None), (BOUGHT, 3, "admin", None)]
    with pytest.raises(NoTries):  # 5 of 6
        await _open_all(filedb, won.play_id, 6)
    with pytest.raises(PriceMoved):
        await _open_all(filedb, won.play_id, 5)
    assert await _rows(filedb) == given
    await _give(filedb, BOUGHT, 2)
    given.append((BOUGHT, 2, "admin", None))
    for _ in range(2):  # the second tap takes nothing more
        await _open_all(filedb, won.play_id, 6)
    paid = [(BONUS, -2, "video", won.play_id), (BOUGHT, -4, "video", won.play_id)]
    assert await _rows(filedb) == given + paid
    assert await _balances(filedb) == (0, 1, 0)

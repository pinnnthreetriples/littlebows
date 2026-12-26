"""The price of a video in tries (services/games/video_price.py): whole numbers, never free, and the
return of the tries checked at what one costs in the biggest pack (economics.py)."""

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.economics import MAX_RTP, check_live_rtp, paid_rtp
from shop_bot.services.games.spend import NoTries
from shop_bot.services.games.tries import BEST_OFF, PACKS, cheapest_stars
from shop_bot.services.games.video_price import PriceMoved, less, pay

PLAYER, PLAY = 5, 7


@pytest.mark.parametrize(
    ("tries", "percent", "left"), [(3, 0, 3), (3, 25, 2), (3, 50, 1), (3, 99, 1), (1, 50, 1)]
)
def test_a_discount_leaves_whole_tries_and_one_at_least(
    tries: int, percent: int, left: int
) -> None:
    assert less(tries, percent) == left


async def _player(maker: async_sessionmaker, won: int, bought: int) -> None:
    async with maker() as session:
        uow = Uow(session)
        uow.add(User(id=PLAYER, first_name="А", bonus_tries=won, game_tries=bought))
        await uow.commit()


async def test_the_won_tries_pay_first_and_the_bought_ones_are_told(
    sessionmaker: async_sessionmaker,
) -> None:
    await _player(sessionmaker, won=2, bought=5)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await pay(uow, PLAYER, PLAY, 3, 3) == 1
        user = await uow.users.get(PLAYER)
        assert user is not None and (user.bonus_tries, user.game_tries) == (0, 4)


async def test_too_few_tries_or_another_price_take_nothing(
    sessionmaker: async_sessionmaker,
) -> None:
    await _player(sessionmaker, won=1, bought=1)
    async with sessionmaker() as session:
        uow = Uow(session)
        with pytest.raises(NoTries):
            await pay(uow, PLAYER, PLAY, 3, 3)
        with pytest.raises(PriceMoved):
            await pay(uow, PLAYER, PLAY, 2, 1)
        assert await uow.users.take_tries(PLAYER + 1, 1, kind="video", ref=PLAY) is None  # nobody's
        user = await uow.users.get(PLAYER)
        assert user is not None and user.tries_balance == 2


async def test_the_return_is_checked_at_the_biggest_packs_price(
    sessionmaker: async_sessionmaker,
) -> None:
    """A price that is right for a single try and wrong for the pack's cheaper one is refused."""
    assert max(PACKS.values()) == BEST_OFF
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await cheapest_stars(uow) == 22.5  # 100 tries for 2250
        pool = list(await uow.games.prizes((await uow.games.tiers())[0].id))
        room = [(s.stars, s.weight) for s in await uow.wallet.sectors()]
        at_25 = paid_rtp(pool, room, 25)
        assert at_25
        edge = 25 * at_25 / MAX_RTP  # the lowest price a single try may have
        low = int(edge / (1 - BEST_OFF / 100))
        assert low > edge
        with pytest.raises(Notice, match=f"{BEST_OFF}%"):
            await check_live_rtp(uow, spin_price=low, first=(0, 0))
        await check_live_rtp(uow, spin_price=low + 2, first=(0, 0))

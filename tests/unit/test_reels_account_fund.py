"""The stars of the account that come back to «Барабаны»: the tries bought with them fill the fund of the
big prizes, each once, while every figure about money leaves them out."""

import asyncio
from datetime import UTC
from random import Random

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.reels import ReelSpin
from shop_bot.repos.reel_stats import ReelStatsRepo
from shop_bot.repos.span import ALL_TIME
from shop_bot.repos.uow import Uow
from shop_bot.services.games import tries_for_stars
from shop_bot.services.games.reels import fund
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.services.lifetime import utc_now
from tests.reels_setup import USER, no_prizes, prize
from tests.unit.test_reels_cost import _fund, _pack, _refund, _shop, _spin, _spins, _user


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "buy_lock", asyncio.Lock())


async def _buy(maker: async_sessionmaker, count: int, stars: int, name: str) -> None:
    async with maker() as session:
        await tries_for_stars.buy(Uow(session), USER, count, stars, name)


async def _kept(maker: async_sessionmaker) -> list[tuple[int, int]]:
    """(paid with money, from the account) of every spin on a bought try, in order."""
    stmt = select(ReelSpin.cost, ReelSpin.returned).where(ReelSpin.source == "bought")
    async with maker() as session:
        rows = await session.execute(stmt.order_by(ReelSpin.play_id))
        return [(cost, returned) for cost, returned in rows]


async def test_a_pack_from_the_account_fills_the_fund_once(filedb: async_sessionmaker) -> None:
    await _shop(filedb, game_stars=122, game_stars_out=122)
    await _buy(filedb, 5, 122, "buy-req-01")
    assert await _fund(filedb) == 0  # bought, not spent there yet
    assert await _spins(filedb, "one", 5) == 0  # no money
    assert await _kept(filedb) == [(0, 25), (0, 25), (0, 24), (0, 24), (0, 24)]
    assert await _fund(filedb) == 61


async def test_the_reports_about_money_leave_them_out(filedb: async_sessionmaker) -> None:
    await _shop(filedb, game_stars=122, game_stars_out=122)
    await _pack(filedb, 1, "charge-1")
    await _buy(filedb, 5, 122, "buy-req-01")
    await _spins(filedb, "one", 6)
    async with filedb() as session:
        groups = await ReelStatsRepo(session).groups(ALL_TIME)
        spun = await Uow(session).reels.spins.latest(None, 10, frozenset())
    assert sum(group.cost for group in groups) == 25
    assert sum(row.cost for row in spun) == 25


async def test_the_money_is_spent_first_and_a_spin_counts_one_try(
    filedb: async_sessionmaker,
) -> None:
    await _shop(filedb, game_stars=122, game_stars_out=122)
    await _buy(filedb, 5, 122, "buy-req-01")
    _, stars = await _pack(filedb, 5, "charge-1")
    assert await _spins(filedb, "all", 10) == stars
    kept = await _kept(filedb)
    assert all((cost > 0) != (returned > 0) for cost, returned in kept)
    assert (sum(c for c, _ in kept), sum(r for _, r in kept)) == (stars, 122)
    assert await _fund(filedb) == (stars + 122) // 2


async def test_a_try_spent_elsewhere_brings_nothing(filedb: async_sessionmaker) -> None:
    """Three of the five pay for videos of the chests, one is played on the wheel: one is spun here."""
    await _shop(filedb, game_stars=122, game_stars_out=122)
    await _buy(filedb, 5, 122, "buy-req-01")
    async with filedb() as session:
        uow = Uow(session)
        assert await uow.users.take_tries(USER, 3, kind="video", ref=1) == 3
        assert await uow.users.take_try(USER, "bought", kind="play", ref=1) is not None
        await uow.commit()
    await _spin(filedb, "last-0001")
    assert await _kept(filedb) == [(0, 24)]
    user = await _user(filedb)
    assert (user.game_tries, user.account_tries, user.account_stars) == (0, 0, 0)


async def test_a_try_won_on_them_costs_nothing(filedb: async_sessionmaker) -> None:
    await _shop(filedb, game_stars=25, game_stars_out=25)
    await _buy(filedb, 1, 25, "buy-req-01")
    async with filedb() as session:
        uow = Uow(session)
        await uow.users.add_tries(USER, 2, bonus=False, kind="prize", ref=1)
        await uow.commit()
    await _spins(filedb, "won", 3)
    assert sorted(await _kept(filedb)) == [(0, 0), (0, 0), (0, 25)]


async def test_money_spent_on_videos_never_makes_a_spin_count_twice(
    filedb: async_sessionmaker,
) -> None:
    """Which tries went for the videos is not kept: the money's price then stands at a spin that took a
    try of the account. That spin counts the money alone."""
    await _shop(filedb, game_stars=122, game_stars_out=122)
    _, stars = await _pack(filedb, 5, "charge-1")
    await _buy(filedb, 5, 122, "buy-req-01")
    async with filedb() as session:
        uow = Uow(session)
        await uow.users.take_tries(USER, 5, kind="video", ref=1)
        await uow.commit()
    await _spins(filedb, "all", 5)
    kept = await _kept(filedb)
    assert sum(cost for cost, _ in kept) == stars
    assert not any(returned for _, returned in kept)


async def test_a_refund_takes_the_money_back_and_leaves_what_the_account_paid(
    filedb: async_sessionmaker,
) -> None:
    await _shop(filedb, game_stars=122, game_stars_out=122)
    number, stars = await _pack(filedb, 5, "charge-1")
    await _buy(filedb, 5, 122, "buy-req-01")
    await _spins(filedb, "all", 7)
    before = [returned for _, returned in await _kept(filedb)]
    assert sum(before) == 50
    await _refund(filedb, number, "charge-1", stars)
    kept = await _kept(filedb)
    assert [cost for cost, _ in kept] == [0] * 7
    assert [returned for _, returned in kept] == before
    assert await _fund(filedb) == 25
    user = await _user(filedb)  # three were left, all of the account; the refund took them
    assert (user.game_tries, user.account_tries, user.account_stars) == (0, 0, 0)
    await _pack(filedb, 1, "charge-2")
    await _spin(filedb, "next-0001")
    assert (await _kept(filedb))[-1] == (25, 0)


async def test_going_round_never_counts_more_than_was_spent(filedb: async_sessionmaker) -> None:
    """Money, account, videos and won tries in any order for a long time: neither figure ever passes
    what was paid, and the lot in hand agrees with the tries there are."""
    await _shop(filedb, game_stars=5000, game_stars_out=5000)
    async with filedb() as session:
        uow = Uow(session)
        await no_prizes(uow)
        for one in (prize("empty", 0, 5, 5), prize("tries", 1, 1, 1), prize("stars", 9, 2, 2)):
            uow.add(one)
        await uow.commit()
    rng, money, account = Random(11), 0, 0  # noqa: S311 - deterministic test sequence
    for turn in range(25):
        if rng.random() < 0.4:
            money += (await _pack(filedb, rng.choice((1, 5)), f"charge-{turn}"))[1]
        else:
            count, price = rng.choice(((1, 25), (5, 122)))
            await _buy(filedb, count, price, f"account-{turn:04}")
            account += price
        async with filedb() as session:
            uow = Uow(session)
            await uow.users.take_tries(USER, rng.choice((0, 0, 1, 2)), kind="video", ref=1)
            await uow.commit()
        for n in range(rng.randrange(6)):
            if not (await _user(filedb)).tries_balance:
                break
            async with filedb() as session:
                name = f"round-{turn:03}-{n}"
                await spin_module.spin(Uow(session), USER, name, utc_now(), rng, tz=UTC)
        user = await _user(filedb)
        assert 0 <= user.account_tries <= user.game_tries
        assert (user.account_stars > 0) == (user.account_tries > 0)
    async with filedb() as session:
        sums = select(func.sum(ReelSpin.cost), func.sum(ReelSpin.returned))
        cost, returned = (await session.execute(sums)).one()
        spent, _won = await Uow(session).reels.spins.money("bought")
    assert 0 < cost <= money and 0 < returned <= account
    assert spent == cost + returned


async def test_a_big_prize_can_be_paid_from_stars_that_came_back(
    filedb: async_sessionmaker,
) -> None:
    """Before, every star won and played again emptied the fund and none filled it."""
    await _shop(filedb, game_stars=1176, game_stars_out=1176)
    await _buy(filedb, 25, 588, "buy-req-01")
    await _buy(filedb, 25, 588, "buy-req-02")
    await _spins(filedb, "many", 50)
    async with filedb() as session:
        uow = Uow(session)
        assert await uow.reels.spins.money("bought") == (1176, 0)
        assert (await fund.big_open(uow)).payable("stars", 500, "bought")
        assert not (await fund.big_open(uow)).payable("stars", 600, "bought")

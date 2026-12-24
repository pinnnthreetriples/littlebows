"""The fuse of the big star prizes of «Барабаны» (services/games/reels/fund.py)."""

import asyncio

import pytest
from sqlalchemy import event
from sqlalchemy.engine import Engine
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import new_game
from shop_bot.services.games.reels import fund
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.services.games.reels.terms import SWITCH
from tests import reels_setup
from tests.reels_setup import NEARLY_SURE, USER, past, player, prize, setup, written
from tests.stored_setting import stored

OTHER = USER + 1


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "buy_lock", asyncio.Lock())


async def run(uow: Uow, request_id: str, **kwargs: object) -> spin_module.SpinResult:
    """A player's spin: an admin's counts for nothing in the fund."""
    return await reels_setup.run(uow, request_id, **{"admin": False} | kwargs)


async def _fuse(uow: Uow, big: int = 500, pct: int = 50) -> None:
    await uow.settings.set(new_game.SWITCH, "1")
    await uow.settings.set(SWITCH, "1")
    await uow.settings.set(fund.BIG_STARS, str(big))
    await uow.settings.set(fund.FUND_PCT, str(pct))
    await uow.commit()


async def _shop(uow: Uow, **user: int) -> None:
    """A big prize all but sure to be drawn when it may be, the empty one, and a small win of
    videos, without which a bought try that may not have the big one is refused."""
    big = prize("stars", 500, weight=NEARLY_SURE, paid_weight=NEARLY_SURE)
    await setup(uow, big, prize("empty", 0), prize("videos", 1), **user)
    await _fuse(uow)


@pytest.mark.parametrize(
    ("kind", "amount", "source", "payable"),
    [
        ("stars", 499, "free", True),
        ("stars", 500, "free", False),
        ("stars", 500, "bonus", False),
        ("stars", 500, "bought", True),
        ("stars", 800, "bought", True),
        ("stars", 801, "bought", False),
        ("videos", 900, "free", True),
    ],
)
def test_what_is_payable(kind: str, amount: int, source: str, payable: bool) -> None:
    assert fund.BigPrizes(500, 800).payable(kind, amount, source) is payable


def test_a_threshold_of_nought_turns_the_fuse_off() -> None:
    assert fund.BigPrizes(0, 0).payable("stars", 10**6, "free")


async def test_the_fund_is_a_share_of_the_paid_stars_less_the_stars_won(uow: Uow) -> None:
    await setup(uow)
    await _fuse(uow, pct=50)
    assert await fund.big_open(uow) == fund.BigPrizes(500, 0)
    await past(uow, cost=1001)
    await past(uow, "stars", 100)
    await past(uow, "videos", 3, cost=200)
    assert (await fund.big_open(uow)).fund == 1201 * 50 // 100 - 100
    await past(uow, "stars", 10_000)
    assert (await fund.big_open(uow)).fund == 0
    await stored(uow, fund.FUND_PCT, "250")  # a damaged row: never more than was paid
    await uow.commit()
    await past(uow, cost=20_000)
    assert (await fund.big_open(uow)).fund == 21_201 - 10_100


async def test_what_free_and_won_tries_win_does_not_drain_the_fund(uow: Uow) -> None:
    await setup(uow)
    await _fuse(uow)
    await past(uow, cost=1000)
    await past(uow, "stars", 400, source="free")
    await past(uow, "stars", 400, source="bonus")
    assert (await fund.big_open(uow)).fund == 500


async def test_an_admins_spins_count_in_nothing(uow: Uow) -> None:
    await setup(uow)
    await _fuse(uow)
    await past(uow, cost=1000)
    await past(uow, cost=5000, admin=True)
    await past(uow, "stars", 300, admin=True)
    assert (await fund.big_open(uow)).fund == 500


async def test_the_fund_is_added_up_from_the_index_alone(uow: Uow) -> None:
    """It is asked under the lock that every writer waits for, over all the spins ever made."""
    asked: list[tuple[str, tuple]] = []

    def note(_conn, _cursor, statement, parameters, _context, _many) -> None:
        asked.append((statement, tuple(parameters)))

    event.listen(Engine, "before_cursor_execute", note)
    try:
        await uow.reels.spins.money("bought")
    finally:
        event.remove(Engine, "before_cursor_execute", note)
    connection = await uow.session.connection()
    plans = [
        (await connection.exec_driver_sql(f"EXPLAIN QUERY PLAN {what}", given)).fetchall()
        for what, given in asked
    ]
    steps = [row[3] for plan in plans for row in plan]
    index = "SEARCH reel_spins USING COVERING INDEX ix_reel_spins_fund (source=? AND admin=?"
    assert len(steps) == 2 and all(step.startswith(index) for step in steps), steps


@pytest.mark.parametrize(
    ("prizes", "source", "read"),
    [
        ([prize("stars", 500)], "bought", True),
        ([prize("stars", 500)], "free", False),
        ([prize("stars", 500, paid_weight=0)], "bought", False),
        ([prize("stars", 499), prize("videos", 900)], "bought", False),
    ],
)
async def test_the_fund_is_added_up_only_for_a_try_that_may_draw_a_big_prize(
    uow: Uow, monkeypatch: pytest.MonkeyPatch, prizes: list, source: str, read: bool
) -> None:
    await setup(uow)
    await _fuse(uow)
    asked: list[str] = []

    async def money(won_by: str) -> tuple[int, int]:
        asked.append(won_by)
        return 4000, 0

    monkeypatch.setattr(uow.reels.spins, "money", money)
    big = await fund.big_for(uow, prizes, source)
    assert big == fund.BigPrizes(500, 2000 if read else 0) and asked == ["bought"] * read


@pytest.mark.parametrize(("paid", "kind"), [(1000, "stars"), (998, "empty")])
async def test_a_bought_try_wins_a_big_prize_the_fund_covers(
    uow: Uow, paid: int, kind: str
) -> None:
    await _shop(uow, game_tries=1)
    await past(uow, cost=paid, source="bought")
    await run(uow, "free")  # takes the day's free try: a free one draws no big prize
    assert (await run(uow, "a")).kind == kind


async def test_a_spin_does_not_count_its_own_price(uow: Uow) -> None:
    await _shop(uow, game_stars=2000)
    await uow.settings.set("game_try_price_stars", "1000")
    await uow.commit()
    await run(uow, "free")
    assert (await run(uow, "a", pay="stars")).kind == "empty"
    assert (await run(uow, "b", pay="stars")).kind == "stars"
    assert (await fund.big_open(uow)).fund == 500  # 1000 paid in, then 500 out


async def test_free_and_won_tries_never_win_a_big_prize(uow: Uow) -> None:
    await _shop(uow, bonus_tries=3)
    await past(uow, cost=10**6)
    results = [await run(uow, request_id) for request_id in "abcd"]
    assert [(r.source, r.kind) for r in results] == [("free", "empty")] + [("bonus", "empty")] * 3


async def test_with_the_fuse_off_a_free_try_may_win_it(uow: Uow) -> None:
    await _shop(uow)
    await _fuse(uow, big=0)
    assert (await run(uow, "a")).kind == "stars"


async def test_a_bought_try_that_could_win_nothing_is_not_spent(uow: Uow) -> None:
    await setup(uow, prize("stars", 500), prize("empty", 0), game_tries=1)
    await _fuse(uow)
    await run(uow, "free")
    with pytest.raises(Notice, match="Призы закончились"):
        await run(uow, "a")
    assert (await player(uow)).game_tries == 1
    assert await written(uow) == (1, 1, 0, 0)


async def test_the_unpayable_prizes_can_be_asked_outside_a_spin(uow: Uow) -> None:
    await setup(uow, prize("stars", 100), prize("stars", 500), prize("stars", 900))
    await _fuse(uow)
    await past(uow, cost=1200)
    assert [
        p.amount for p in fund.closed(await fund.big_open(uow), await uow.reels.prizes.all())
    ] == [900]


async def test_two_spins_at_once_cannot_both_use_the_fund(filedb: async_sessionmaker) -> None:
    async with filedb() as s:
        uow = Uow(s)
        await _shop(uow, game_tries=1)
        uow.add(User(id=OTHER, game_tries=1))
        await uow.commit()
        await past(uow, cost=1000)
        for user_id in (USER, OTHER):
            await run(uow, f"free-{user_id}", user_id=user_id)

    async def one(user_id: int) -> str:
        async with filedb() as s:
            return (await run(Uow(s), f"paid-{user_id}", user_id=user_id)).kind

    assert sorted(await asyncio.gather(one(USER), one(OTHER))) == ["empty", "stars"]
    async with filedb() as s:
        assert await Uow(s).reels.spins.money("bought") == (1000, 500)

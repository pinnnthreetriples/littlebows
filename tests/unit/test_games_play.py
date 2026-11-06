import asyncio
from datetime import datetime
from random import Random

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.catalog import StockItem
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import BalanceOp, Order, User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.play import PlayResult, Shortfall, play
from tests.unit.test_games_roll import seeded

NOW = datetime(2026, 11, 6, 12, 0)
USER = 91


async def _setup(
    uow: Uow, balance: int = 1000, kind: str = "wheel", enabled: bool = True
) -> tuple[int, int]:
    """The demo shop: product n costs n dollars, odd ones are auto-delivered with 3 units.
    Returns (game id, id of the game's first tier)."""
    uow.add(User(id=USER, balance_cents=balance))
    game = await uow.games.game_by_kind(kind)
    assert game is not None
    game.enabled = enabled
    (tier, *_) = await uow.games.tiers(game.id)
    await uow.commit()
    return game.id, tier.id


async def _prize(uow: Uow, tier_id: int, product_id: int, weight: int = 1) -> None:
    await uow.games.add_prize(tier_id, product_id, weight)
    await uow.commit()


async def _counts(uow: Uow) -> tuple[int, int, int]:
    s = uow.session
    return (
        int(await s.scalar(select(func.count()).select_from(Order)) or 0),
        int(await s.scalar(select(func.count()).select_from(GamePlay)) or 0),
        int(await s.scalar(select(func.count()).select_from(BalanceOp)) or 0),
    )


async def _balance(uow: Uow) -> int:
    user = await uow.users.get(USER)
    assert user is not None
    await uow.refresh(user)
    return user.balance_cents


def _rng() -> Random:
    return seeded(11)


async def test_paid_play_debits_the_stake_and_gives_the_prize(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow)
    await _prize(uow, tier_id, 1)
    res = await play(uow, USER, game_id, tier_id, "r1", NOW, _rng())
    assert (res.product_id, res.stake_cents, res.free) == (1, 100, False)
    assert res.price_cents == 100 and res.balance_cents == 900 and res.params == {"segment": 0}
    order = await uow.orders.get(res.order_id or 0)
    assert order is not None
    assert (order.source, order.total_cents, order.status, order.content) == (
        "game",
        100,
        "delivered",
        "DEMO-1-1",
    )
    item = await uow.session.scalar(select(StockItem).where(StockItem.order_id == order.id))
    assert item is not None and item.content == "DEMO-1-1"
    op = await uow.session.scalar(select(BalanceOp).where(BalanceOp.kind == "game"))
    assert op is not None and op.delta_cents == -100 and op.order_id == order.id


async def test_free_play_works_once_then_refuses(uow: Uow) -> None:
    game_id, _ = await _setup(uow, balance=0)
    game = await uow.games.game(game_id)
    assert game is not None
    game.free_product_id = 2
    await uow.commit()
    res = await play(uow, USER, game_id, None, "f1", NOW, _rng())
    assert (res.free, res.stake_cents, res.product_id, res.balance_cents) == (True, 0, 2, 0)
    assert await uow.games.has_free_play(USER, game_id)
    with pytest.raises(Notice, match="Бесплатная попытка"):
        await play(uow, USER, game_id, None, "f2", NOW, _rng())
    assert (await _counts(uow))[:2] == (1, 1)


async def test_free_play_needs_a_free_product(uow: Uow) -> None:
    game_id, _ = await _setup(uow)
    with pytest.raises(Notice, match="недоступна"):
        await play(uow, USER, game_id, None, "f1", NOW, _rng())


async def test_same_request_id_returns_the_same_play_and_charges_once(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow)
    await _prize(uow, tier_id, 2)
    first = await play(uow, USER, game_id, tier_id, "same", NOW, _rng())
    again = await play(uow, USER, game_id, tier_id, "same", NOW, _rng())
    assert isinstance(again, PlayResult) and again == first
    assert await _balance(uow) == 900
    assert await _counts(uow) == (1, 1, 1)


async def test_not_enough_money_raises_shortfall_and_writes_nothing(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow, balance=30)
    await _prize(uow, tier_id, 1)
    with pytest.raises(Shortfall) as caught:
        await play(uow, USER, game_id, tier_id, "r1", NOW, _rng())
    assert caught.value.need_cents == 70
    assert await _balance(uow) == 30
    assert await _counts(uow) == (0, 0, 0)
    assert await uow.catalog.stock_left(1) == 3


async def test_out_of_stock_prizes_are_skipped(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow)
    await uow.catalog.clear_stock(1)
    product = await uow.catalog.product(5)
    assert product is not None
    product.active = False
    await uow.commit()
    for pid in (1, 5, 4):  # no units, switched off, and the only one that can win
        await _prize(uow, tier_id, pid)
    for n in range(6):
        res = await play(uow, USER, game_id, tier_id, f"r{n}", NOW, _rng())
        assert res.product_id == 4


async def test_no_prize_left_is_a_notice_without_a_charge(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow)
    await uow.catalog.clear_stock(1)
    await _prize(uow, tier_id, 1)
    with pytest.raises(Notice, match="Призы закончились"):
        await play(uow, USER, game_id, tier_id, "r1", NOW, _rng())
    assert await _balance(uow) == 1000
    assert await _counts(uow) == (0, 0, 0)


async def test_a_disabled_game_or_tier_is_refused(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow, enabled=False)
    await _prize(uow, tier_id, 2)
    with pytest.raises(Notice, match="недоступна"):
        await play(uow, USER, game_id, tier_id, "r1", NOW, _rng())
    game = await uow.games.game(game_id)
    assert game is not None
    game.enabled = True
    await uow.games.update_tier(tier_id, enabled=False)
    await uow.commit()
    with pytest.raises(Notice, match="недоступна"):
        await play(uow, USER, game_id, tier_id, "r2", NOW, _rng())
    other = await uow.games.game_by_kind("dice")
    assert other is not None
    (foreign, *_) = await uow.games.tiers(other.id)
    with pytest.raises(Notice, match="недоступна"):
        await play(uow, USER, game_id, foreign.id, "r3", NOW, _rng())
    assert await _counts(uow) == (0, 0, 0)


async def test_the_prize_rank_shapes_the_animation(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow, balance=100_000, kind="dice")
    await _prize(uow, tier_id, 2)
    await _prize(uow, tier_id, 8)
    seen = set()
    for n in range(30):
        res = await play(uow, USER, game_id, tier_id, f"r{n}", NOW, seeded(n))
        total = sum(res.params["dice"])
        assert (res.product_id == 2 and total <= 6) or (res.product_id == 8 and total >= 11)
        seen.add(res.product_id)
    assert seen == {2, 8}


async def test_stats_count_stakes_and_prize_cost(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow)
    await _prize(uow, tier_id, 3)
    await play(uow, USER, game_id, tier_id, "r1", NOW, _rng())
    await play(uow, USER, game_id, tier_id, "r2", NOW, _rng())
    stats = (await uow.games.stats())[game_id]
    assert (stats.plays, stats.revenue_cents, stats.prize_cost_cents) == (2, 200, 600)
    last = await uow.games.last_play(USER)
    assert last is not None and last.request_id == "r2"


async def test_two_plays_at_once_cannot_both_take_the_last_unit(
    filedb: async_sessionmaker,
) -> None:
    async with filedb() as s:
        uow = Uow(s)
        game_id, tier_id = await _setup(uow)
        await uow.catalog.clear_stock(1)
        await uow.catalog.add_stock(1, ["LAST"])
        await _prize(uow, tier_id, 1)

    async def one(request_id: str) -> object:
        async with filedb() as s:
            try:
                return await play(Uow(s), USER, game_id, tier_id, request_id, NOW, _rng())
            except Notice as notice:
                return notice

    results = await asyncio.gather(one("a"), one("b"))
    assert sorted(type(r).__name__ for r in results) == ["Notice", "PlayResult"]
    async with filedb() as s:
        uow = Uow(s)
        assert await _balance(uow) == 900
        assert (await _counts(uow))[:2] == (1, 1)
        item = await s.scalar(select(StockItem).where(StockItem.content == "LAST"))
        assert item is not None and item.order_id is not None

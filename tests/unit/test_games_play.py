import asyncio
from datetime import datetime
from random import Random

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import BalanceOp, Order, User
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.play import PlayResult, Shortfall, play
from tests.unit.test_games_roll import seeded

NOW = datetime(2026, 11, 6, 12, 0)
USER = 91
LINKS = [f"https://mega.nz/{n}" for n in range(1, 11)]


async def _setup(
    uow: Uow,
    balance: int = 1000,
    kind: str = "wheel",
    enabled: bool = True,
    links: int = 10,
) -> tuple[int, int]:
    """A game, a user and `links` videos in the archive (the price of one video is $1).
    Returns (game id, id of the game's first tier)."""
    uow.add(User(id=USER, balance_cents=balance))
    await uow.videos.add_links(LINKS[:links])
    game = await uow.games.game_by_kind(kind)
    assert game is not None
    game.enabled = enabled
    (tier, *_) = await uow.games.tiers(game.id)
    await uow.commit()
    return game.id, tier.id


async def _prize(uow: Uow, tier_id: int, videos: int, weight: int = 1) -> None:
    await uow.games.add_prize(tier_id, videos, weight)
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


async def test_paid_play_debits_the_stake_and_gives_the_videos(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow)
    await _prize(uow, tier_id, 2)
    res = await play(uow, USER, game_id, tier_id, "r1", NOW, _rng())
    assert (res.videos, res.stake_cents, res.free) == (2, 100, False)
    assert res.price_cents == 200 and res.balance_cents == 900 and res.params == {"segment": 0}
    order = await uow.orders.get(res.order_id or 0)
    assert order is not None
    assert (order.source, order.total_cents, order.status) == ("game", 100, "delivered")
    assert order.content.splitlines() == LINKS[:2]
    assert await uow.videos.bought(USER, 10, 0) == [LINKS[1], LINKS[0]]
    op = await uow.session.scalar(select(BalanceOp).where(BalanceOp.kind == "game"))
    assert op is not None and op.delta_cents == -100 and op.order_id == order.id


async def test_the_next_play_gives_videos_the_player_has_not_had(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow, links=4)
    await _prize(uow, tier_id, 3)
    await play(uow, USER, game_id, tier_id, "r1", NOW, _rng())
    second = await play(uow, USER, game_id, tier_id, "r2", NOW, _rng())
    order = await uow.orders.get(second.order_id or 0)
    assert order is not None
    # One unseen link first, then the ones seen longest ago.
    assert order.content.splitlines() == [LINKS[3], LINKS[0], LINKS[1]]


async def test_an_empty_prize_costs_the_stake_and_sends_nothing(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow)
    await _prize(uow, tier_id, 0, weight=1000)
    await _prize(uow, tier_id, 1, weight=1)
    res = await play(uow, USER, game_id, tier_id, "r1", NOW, seeded(1))
    assert (res.videos, res.order_id, res.price_cents, res.stake_cents) == (0, None, 0, 100)
    assert res.balance_cents == 900
    assert await _counts(uow) == (0, 1, 1)
    op = await uow.session.scalar(select(BalanceOp).where(BalanceOp.kind == "game"))
    assert op is not None and op.delta_cents == -100 and op.order_id is None
    assert await uow.session.scalar(select(func.count()).select_from(VideoIssue)) == 0


async def test_free_play_works_once_then_refuses(uow: Uow) -> None:
    game_id, _ = await _setup(uow, balance=0)
    game = await uow.games.game(game_id)
    assert game is not None
    game.free_videos = 3
    await uow.commit()
    res = await play(uow, USER, game_id, None, "f1", NOW, _rng())
    assert (res.free, res.stake_cents, res.videos, res.balance_cents) == (True, 0, 3, 0)
    assert await uow.games.has_free_play(USER, game_id)
    with pytest.raises(Notice, match="Бесплатная попытка"):
        await play(uow, USER, game_id, None, "f2", NOW, _rng())
    assert (await _counts(uow))[:2] == (1, 1)


async def test_free_play_needs_free_videos(uow: Uow) -> None:
    game_id, _ = await _setup(uow)
    with pytest.raises(Notice, match="недоступна"):
        await play(uow, USER, game_id, None, "f1", NOW, _rng())


async def test_a_free_prize_larger_than_the_archive_is_sold_out(uow: Uow) -> None:
    game_id, _ = await _setup(uow, links=2)
    game = await uow.games.game(game_id)
    assert game is not None
    game.free_videos = 3
    await uow.commit()
    with pytest.raises(Notice, match="Призы закончились"):
        await play(uow, USER, game_id, None, "f1", NOW, _rng())
    assert await _counts(uow) == (0, 0, 0)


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
    assert await uow.videos.bought_count(USER) == 0


async def test_prizes_larger_than_the_archive_are_skipped(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow, links=3)
    for videos in (5, 10, 2):  # the archive has 3: only the last one can be paid in full
        await _prize(uow, tier_id, videos)
    for n in range(6):
        res = await play(uow, USER, game_id, tier_id, f"r{n}", NOW, _rng())
        assert res.videos == 2


async def test_no_prize_left_is_a_notice_without_a_charge(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow, links=0)
    await _prize(uow, tier_id, 1)
    await _prize(uow, tier_id, 0)  # an empty prize alone is nothing to play for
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
    await _prize(uow, tier_id, 1)
    await _prize(uow, tier_id, 8)
    seen = set()
    for n in range(30):
        res = await play(uow, USER, game_id, tier_id, f"r{n}", NOW, seeded(n))
        total = sum(res.params["dice"])
        assert (res.videos == 1 and total <= 6) or (res.videos == 8 and total >= 11)
        seen.add(res.videos)
    assert seen == {1, 8}


async def test_stats_count_stakes_and_videos_given(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow)
    await _prize(uow, tier_id, 3)
    await play(uow, USER, game_id, tier_id, "r1", NOW, _rng())
    await play(uow, USER, game_id, tier_id, "r2", NOW, _rng())
    stats = (await uow.games.stats())[game_id]
    assert (stats.plays, stats.revenue_cents, stats.videos) == (2, 200, 6)
    last = await uow.games.last_play(USER)
    assert last is not None and last.request_id == "r2"
    assert await uow.games.recent_wins(5) == [("", 3), ("", 3)]


async def test_two_plays_at_once_cannot_both_win_more_than_the_archive_holds(
    filedb: async_sessionmaker,
) -> None:
    async with filedb() as s:
        uow = Uow(s)
        game_id, tier_id = await _setup(uow, links=1)
        await _prize(uow, tier_id, 1)

    async def one(request_id: str) -> object:
        async with filedb() as s:
            try:
                return await play(Uow(s), USER, game_id, tier_id, request_id, NOW, _rng())
            except Notice as notice:
                return notice

    results = await asyncio.gather(one("a"), one("b"))
    assert sorted(type(r).__name__ for r in results) == ["PlayResult", "PlayResult"]
    async with filedb() as s:
        uow = Uow(s)
        assert await _balance(uow) == 800
        assert (await _counts(uow))[:2] == (2, 2)
        # Both got the one video there is: the archive re-issues it when nothing new is left.
        assert await uow.videos.bought_count(USER) == 2

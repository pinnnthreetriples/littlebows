import asyncio
from datetime import datetime
from random import Random

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import Order, User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.play import PlayResult, play
from tests.unit.test_games_roll import seeded

NOW = datetime(2026, 11, 6, 12, 0)
USER = 91
LINKS = [f"https://mega.nz/{n}" for n in range(1, 11)]


async def _setup(
    uow: Uow,
    kind: str = "wheel",
    enabled: bool = True,
    links: int = 10,
    free_videos: int | None = 2,
) -> tuple[int, int]:
    """A game with a free prize of `free_videos` videos, a user and `links` videos in the archive
    (the price of one video is $1). Returns (game id, id of the game's first tier)."""
    uow.add(User(id=USER))
    await uow.videos.add_links(LINKS[:links])
    game = await uow.games.game_by_kind(kind)
    assert game is not None
    game.enabled, game.free_videos = enabled, free_videos
    (tier, *_) = await uow.games.tiers(game.id)
    await uow.commit()
    return game.id, tier.id


async def _counts(uow: Uow) -> tuple[int, int]:
    s = uow.session
    return (
        int(await s.scalar(select(func.count()).select_from(Order)) or 0),
        int(await s.scalar(select(func.count()).select_from(GamePlay)) or 0),
    )


def _rng() -> Random:
    return seeded(11)


async def test_the_free_play_gives_the_videos_once_then_refuses(uow: Uow) -> None:
    game_id, _ = await _setup(uow)
    res = await play(uow, USER, game_id, None, "f1", NOW, _rng())
    assert (res.videos, res.stake_cents, res.free) == (2, 0, True)
    assert res.price_cents == 200
    order = await uow.orders.get(res.order_id or 0)
    assert order is not None
    assert (order.source, order.total_cents, order.status) == ("game", 0, "delivered")
    assert order.content.splitlines() == LINKS[:2]
    assert [url for url, _ in await uow.videos.issued(USER)] == [LINKS[1], LINKS[0]]
    with pytest.raises(Notice, match="Бесплатная попытка"):
        await play(uow, USER, game_id, None, "f2", NOW, _rng())
    assert await _counts(uow) == (1, 1)


async def test_the_next_game_gives_videos_the_player_has_not_had(uow: Uow) -> None:
    game_id, _ = await _setup(uow, links=3, free_videos=2)
    other = await uow.games.game_by_kind("dice")
    assert other is not None
    other.enabled, other.free_videos = True, 2
    await uow.commit()
    await play(uow, USER, game_id, None, "r1", NOW, _rng())
    second = await play(uow, USER, other.id, None, "r2", NOW, _rng())
    order = await uow.orders.get(second.order_id or 0)
    assert order is not None
    # One unseen link first, then the one seen longest ago.
    assert order.content.splitlines() == [LINKS[2], LINKS[0]]


async def test_a_paid_play_is_not_available_yet(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow)
    with pytest.raises(Notice, match="Платные попытки"):
        await play(uow, USER, game_id, tier_id, "r1", NOW, _rng())
    assert await _counts(uow) == (0, 0)
    assert await uow.videos.issued(USER) == []


async def test_free_play_needs_free_videos(uow: Uow) -> None:
    game_id, _ = await _setup(uow, free_videos=None)
    with pytest.raises(Notice, match="недоступна"):
        await play(uow, USER, game_id, None, "f1", NOW, _rng())


async def test_a_free_prize_larger_than_the_archive_is_sold_out(uow: Uow) -> None:
    game_id, _ = await _setup(uow, links=1, free_videos=3)
    with pytest.raises(Notice, match="Призы закончились"):
        await play(uow, USER, game_id, None, "f1", NOW, _rng())
    assert await _counts(uow) == (0, 0)


async def test_same_request_id_returns_the_same_play_and_gives_once(uow: Uow) -> None:
    game_id, _ = await _setup(uow)
    first = await play(uow, USER, game_id, None, "same", NOW, _rng())
    again = await play(uow, USER, game_id, None, "same", NOW, _rng())
    assert isinstance(again, PlayResult) and again == first and again.replayed
    assert await _counts(uow) == (1, 1)


async def test_a_disabled_game_is_refused(uow: Uow) -> None:
    game_id, _ = await _setup(uow, enabled=False)
    with pytest.raises(Notice, match="недоступна"):
        await play(uow, USER, game_id, None, "r1", NOW, _rng())
    assert await _counts(uow) == (0, 0)


async def test_stats_count_plays_and_videos_given(uow: Uow) -> None:
    game_id, _ = await _setup(uow)
    await play(uow, USER, game_id, None, "r1", NOW, _rng())
    stats = (await uow.games.stats())[game_id]
    assert (stats.plays, stats.revenue_cents, stats.videos) == (1, 0, 2)
    last = await uow.games.last_play(USER)
    assert last is not None and last.request_id == "r1"
    assert await uow.games.recent_wins(5) == [("", 2)]


async def test_two_players_at_once_both_get_the_one_video_there_is(
    filedb: async_sessionmaker,
) -> None:
    async with filedb() as s:
        uow = Uow(s)
        game_id, _ = await _setup(uow, links=1, free_videos=1)
        s.add(User(id=USER + 1))
        await s.commit()

    async def one(user: int, request_id: str) -> object:
        async with filedb() as s:
            try:
                return await play(Uow(s), user, game_id, None, request_id, NOW, _rng())
            except Notice as notice:
                return notice

    results = await asyncio.gather(one(USER, "a"), one(USER + 1, "b"))
    assert sorted(type(r).__name__ for r in results) == ["PlayResult", "PlayResult"]
    async with filedb() as s:
        assert await _counts(Uow(s)) == (2, 2)

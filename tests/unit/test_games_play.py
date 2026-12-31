import asyncio
from datetime import UTC, datetime
from random import Random

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import Order, User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import play as play_module
from shop_bot.services.games.daily import day_of, resets_in
from shop_bot.services.games.play import PlayResult, play
from shop_bot.services.games.spend import NoTries
from tests.limits_off import limits_off
from tests.sapper_on import sapper_on
from tests.unit.test_games_roll import seeded
from tests.video_stock import stock

NOW = datetime(2026, 11, 6, 12, 0)
USER = 91
LINKS = [f"https://mega.nz/{n}" for n in range(1, 11)]


async def _setup(
    uow: Uow,
    kind: str = "wheel",
    enabled: bool = True,
    links: int = 10,
    prizes: tuple[tuple[int, int], ...] = ((2, 1),),
    tries: int = 0,
    limits: bool = False,
) -> tuple[int, int]:
    """A game whose pool (every game's) is exactly these (videos, weight) prizes, a user with
    `tries` bought tries and `links` videos in the archive (a video is $1). Returns (game id, tier id). The
    hidden limits of the free game are off unless `limits` (tests/unit/test_game_limits*.py)."""
    uow.add(User(id=USER, game_tries=tries))
    if not limits:
        await limits_off(uow)
    await stock(uow, LINKS[:links])
    game = await uow.games.game_by_kind(kind)
    assert game is not None
    game.enabled = enabled
    tier = await uow.games.main_tier()
    for old in await uow.games.prizes(tier.id):
        await uow.games.delete_prize(old.id)
    for videos, weight in prizes:
        await uow.games.add_prize(tier.id, videos, weight)
    await uow.commit()
    return game.id, tier.id


async def _counts(uow: Uow) -> tuple[int, int]:
    s = uow.session
    return (
        int(await s.scalar(select(func.count()).select_from(Order)) or 0),
        int(await s.scalar(select(func.count()).select_from(GamePlay)) or 0),
    )


async def _tries(uow: Uow) -> int:
    user = await uow.users.get(USER)
    assert user is not None
    await uow.refresh(user)
    return user.tries_balance  # what the player sees: won and bought


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    """The plays' lock is shared by the whole process; each test's event loop gets its own."""
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())


def _rng() -> Random:
    return seeded(11)


async def test_the_free_play_gives_the_videos_once_a_day_then_refuses(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow)
    res = await play(uow, USER, game_id, "f1", NOW, _rng(), tz=UTC)
    assert (res.videos, res.free, res.price_cents) == (2, True, 200)
    assert res.params == {"segment": 0}
    order = await uow.orders.get(res.order_id or 0)
    assert order is not None
    assert (order.source, order.total_cents, order.status) == ("game", 0, "delivered")
    given = order.content.splitlines()
    assert len(set(given)) == 2 and set(given) <= set(LINKS)
    assert [url for url, _ in await uow.videos.issued(USER)] == given[::-1]
    row = await uow.games.play_by_id(res.play_id)
    assert row is not None and (row.day, row.tier_id) == ("2026-11-06", tier_id)
    with pytest.raises(NoTries, match="Попытки закончились"):
        await play(uow, USER, game_id, "f2", NOW, _rng(), tz=UTC)
    assert await _counts(uow) == (1, 1)


async def test_the_free_try_comes_back_at_midnight_shop_time(uow: Uow) -> None:
    game_id, _ = await _setup(uow)
    late = datetime(2026, 11, 6, 23, 59, 59)
    await play(uow, USER, game_id, "late", late, _rng(), tz=UTC)
    with pytest.raises(NoTries):
        await play(uow, USER, game_id, "late2", datetime(2026, 11, 6, 23, 59, 59), _rng(), tz=UTC)
    after = await play(uow, USER, game_id, "early", datetime(2026, 11, 7, 0, 0, 0), _rng(), tz=UTC)
    assert after.free is True
    assert [await _tries(uow)] == [0]


def test_the_day_and_the_time_to_the_next_free_try() -> None:
    assert day_of(datetime(2026, 11, 6, 23, 59, 59)) == "2026-11-06"
    assert day_of(datetime(2026, 11, 7, 0, 0, 0)) == "2026-11-07"
    assert resets_in(datetime(2026, 11, 6, 23, 59, 59)) == 1
    assert resets_in(datetime(2026, 11, 7, 0, 0, 0)) == 86400
    assert resets_in(datetime(2026, 11, 6, 21, 30, 0)) == 2 * 3600 + 30 * 60


async def test_another_game_gives_no_second_free_try(uow: Uow) -> None:
    wheel, _ = await _setup(uow, links=10)
    mines = await uow.games.game_by_kind("mines")
    assert mines is not None
    await sapper_on(uow)
    assert (await play(uow, USER, wheel, "w", NOW, _rng(), tz=UTC)).free
    for n, game_id in enumerate((mines.id, wheel)):
        with pytest.raises(NoTries):
            await play(uow, USER, game_id, f"again-{n}", NOW, _rng(), tz=UTC)
    assert await _tries(uow) == 0


async def test_a_bought_try_is_used_only_after_the_free_one(uow: Uow) -> None:
    game_id, _ = await _setup(uow, tries=2)
    free = await play(uow, USER, game_id, "a", NOW, _rng(), tz=UTC)
    assert (free.free, await _tries(uow)) == (True, 2)
    paid = await play(uow, USER, game_id, "b", NOW, _rng(), tz=UTC)
    assert (paid.free, await _tries(uow)) == (False, 1)
    row = await uow.games.play_by_id(paid.play_id)
    assert row is not None and row.day is None
    await play(uow, USER, game_id, "c", NOW, _rng(), tz=UTC)
    assert await _tries(uow) == 0
    with pytest.raises(NoTries):
        await play(uow, USER, game_id, "d", NOW, _rng(), tz=UTC)
    assert await _counts(uow) == (3, 3)


async def test_there_is_one_free_try_a_day_for_all_the_games(uow: Uow) -> None:
    wheel, _ = await _setup(uow, tries=1)
    mines = await uow.games.game_by_kind("mines")
    assert mines is not None
    await play(uow, USER, wheel, "a", NOW, _rng(), tz=UTC)  # the wheel's free try
    await sapper_on(uow)
    paid = await play(uow, USER, mines.id, "b", NOW, _rng(), tz=UTC)  # a bought one, in any game
    assert (paid.free, await _tries(uow)) == (False, 0)
    with pytest.raises(NoTries):
        await play(uow, USER, mines.id, "c", NOW, _rng(), tz=UTC)


async def test_a_paid_play_that_cannot_give_its_prize_keeps_the_try(uow: Uow) -> None:
    game_id, _ = await _setup(uow, tries=1, links=2, prizes=((2, 1),))
    await play(uow, USER, game_id, "a", NOW, _rng(), tz=UTC)  # the free try takes the 2 videos
    await uow.videos.remove_links(LINKS[:1])  # one video left: the prize of 2 is not drawable
    await uow.commit()
    with pytest.raises(Notice, match="Призы закончились"):
        await play(uow, USER, game_id, "b", NOW, _rng(), tz=UTC)
    assert (await _tries(uow), (await _counts(uow))[1]) == (1, 1)


async def test_the_next_game_gives_videos_the_player_has_not_had(uow: Uow) -> None:
    game_id, _ = await _setup(uow, links=3, tries=1)
    other = await uow.games.game_by_kind("mines")
    assert other is not None
    await sapper_on(uow)
    tier = await uow.games.main_tier()
    for old in await uow.games.prizes(tier.id):
        await uow.games.delete_prize(old.id)
    await uow.games.add_prize(tier.id, 2, 1)
    await uow.commit()
    first = await play(uow, USER, game_id, "r1", NOW, _rng(), tz=UTC)
    first_order = await uow.orders.get(first.order_id or 0)
    assert first_order is not None
    had = first_order.content.splitlines()
    second = await play(uow, USER, other.id, "r2", NOW, _rng(), tz=UTC)
    order = await uow.orders.get(second.order_id or 0)
    assert order is not None
    # The one unseen link first, then a random one from the new round.
    [unseen] = set(LINKS[:3]) - set(had)
    last, repeat = order.content.splitlines()
    assert last == unseen and repeat in had


async def test_an_empty_prize_sends_nothing_but_uses_the_try(uow: Uow) -> None:
    game_id, _ = await _setup(uow, prizes=((0, 1_000_000), (1, 1)))
    res = await play(uow, USER, game_id, "e", NOW, _rng(), tz=UTC)
    assert (res.videos, res.order_id, res.free) == (0, None, True)
    assert await _counts(uow) == (0, 1)
    with pytest.raises(NoTries):
        await play(uow, USER, game_id, "e2", NOW, _rng(), tz=UTC)


async def test_a_pool_with_nothing_to_win_is_sold_out(uow: Uow) -> None:
    game_id, _ = await _setup(uow, links=1, prizes=((3, 1), (0, 5)))
    with pytest.raises(Notice, match="Призы закончились"):
        await play(uow, USER, game_id, "f1", NOW, _rng(), tz=UTC)
    assert await _counts(uow) == (0, 0)


async def test_a_tier_other_than_the_pool_or_a_disabled_pool_is_unavailable(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow)
    mines = await uow.games.game_by_kind("mines")
    assert mines is not None
    await sapper_on(uow)
    own = await uow.games.add_tier(mines.id, "Старый")  # like the old tiers of the mines
    await uow.games.add_prize(own.id, 2)
    with pytest.raises(Notice, match="недоступна"):
        await play(uow, USER, mines.id, "r1", NOW, _rng(), tz=UTC, tier_id=own.id)
    await uow.games.update_tier(tier_id, enabled=False)
    with pytest.raises(Notice, match="недоступна"):
        await play(uow, USER, game_id, "r2", NOW, _rng(), tz=UTC, tier_id=tier_id)
    assert await _counts(uow) == (0, 0)


async def test_same_request_id_returns_the_same_play_and_gives_once(uow: Uow) -> None:
    game_id, _ = await _setup(uow, tries=3)
    first = await play(uow, USER, game_id, "same", NOW, _rng(), tz=UTC)
    again = await play(uow, USER, game_id, "same", NOW, _rng(), tz=UTC)
    assert isinstance(again, PlayResult) and again == first and again.replayed
    assert await _counts(uow) == (1, 1) and await _tries(uow) == 3


async def test_a_disabled_game_is_refused(uow: Uow) -> None:
    game_id, _ = await _setup(uow, enabled=False)
    with pytest.raises(Notice, match="недоступна"):
        await play(uow, USER, game_id, "r1", NOW, _rng(), tz=UTC)
    assert await _counts(uow) == (0, 0)


async def test_stats_count_plays_and_videos_by_the_try_spent(uow: Uow) -> None:
    game_id, _ = await _setup(uow, tries=1)
    await play(uow, USER, game_id, "r1", NOW, _rng(), tz=UTC)
    await play(uow, USER, game_id, "r2", NOW, _rng(), tz=UTC)
    stats = (await uow.games.stats())[game_id]
    assert (stats.plays, stats.free_plays, stats.bonus_plays, stats.bought_plays) == (2, 1, 0, 1)
    assert (stats.videos, stats.free_videos, stats.bought_videos) == (4, 2, 2)
    last = await uow.games.last_play(USER)
    assert last is not None and last.request_id == "r2"
    assert await uow.games.recent_wins(5) == [("", 2), ("", 2)]


async def test_two_players_at_once_both_get_the_one_video_there_is(
    filedb: async_sessionmaker,
) -> None:
    async with filedb() as s:
        uow = Uow(s)
        game_id, _ = await _setup(uow, links=1, prizes=((1, 1),))
        s.add(User(id=USER + 1))
        await s.commit()

    async def one(user: int, request_id: str) -> object:
        async with filedb() as s:
            try:
                return await play(Uow(s), user, game_id, request_id, NOW, _rng(), tz=UTC)
            except Notice as notice:
                return notice

    results = await asyncio.gather(one(USER, "a"), one(USER + 1, "b"))
    assert sorted(type(r).__name__ for r in results) == ["PlayResult", "PlayResult"]
    async with filedb() as s:
        assert await _counts(Uow(s)) == (2, 2)


async def test_the_last_bought_try_goes_to_one_of_two_parallel_plays(
    filedb: async_sessionmaker,
) -> None:
    async with filedb() as s:
        game_id, _ = await _setup(Uow(s), tries=1, prizes=((1, 1),))
        await play(Uow(s), USER, game_id, "free", NOW, _rng(), tz=UTC)  # the free try is spent

    async def one(request_id: str) -> object:
        async with filedb() as s:
            try:
                return await play(Uow(s), USER, game_id, request_id, NOW, _rng(), tz=UTC)
            except Notice as notice:
                return notice

    results = await asyncio.gather(one("a"), one("b"))
    assert sorted(type(r).__name__ for r in results) == ["NoTries", "PlayResult"]
    async with filedb() as s:
        assert await _tries(Uow(s)) == 0

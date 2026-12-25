"""The feed of the latest wins for the new game's running line: real, masked, cached."""

import json
from datetime import datetime, timedelta

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.room import RoomSpin
from shop_bot.db.models.shop import User
from shop_bot.repos.games import GameRepo
from shop_bot.repos.uow import Uow
from shop_bot.services.games import wins_feed as feed_module
from shop_bot.services.games.wins_feed import CACHE_TTL, who_of, wins_feed
from shop_bot.services.identity import GUEST_NAME
from shop_bot.services.lifetime import utc_now
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.contract_shapes import check

NOW = utc_now()
NAMES = {1: "Анна", 2: "bob", 3: "🎉Кира", 4: "Мария Иванова", 5: "123", 6: GUEST_NAME}


async def _users(maker: async_sessionmaker) -> int:
    """The players of NAMES (ids 1000001..) and the id of the wheel game."""
    game_id, _ = await open_game(maker)
    async with maker() as session:
        for n, name in NAMES.items():
            session.add(User(id=1_000_000 + n, first_name=name, username=f"user_{n}"))
        await session.commit()
    return game_id


async def _play(maker, game_id: int, n: int, at, tag: str, **won: int) -> None:
    async with maker() as session:
        session.add(
            GamePlay(
                user_id=1_000_000 + n,
                game_id=game_id,
                free=False,
                source="bought",
                request_id=f"feed-{tag}",
                created_at=at,
                **won,
            )
        )
        await session.commit()


async def _spin(maker, n: int, at, tag: str, stars: int) -> None:
    async with maker() as session:
        session.add(
            RoomSpin(
                user_id=1_000_000 + n,
                request_id=f"spin-{tag}",
                prize_id=1,
                stars=stars,
                created_at=at,
            )
        )
        await session.commit()


async def _five(maker, game_id: int) -> None:
    for i in range(5):
        await _play(maker, game_id, 1, NOW - timedelta(minutes=10 + i), f"f{i}", videos_count=i + 1)


async def _feed(maker, now=None) -> list[dict]:
    async with maker() as session:
        return await wins_feed(Uow(session), now)


@pytest.mark.parametrize(
    ("name", "who"),
    [
        ("Анна", "А***"),
        ("anna", "A***"),
        ("🎉 Кира", "К***"),
        ("  мария Иванова", "М***"),
        ("", ""),
        ("123", ""),
        ("😀😀", ""),
        ("ٱحمد", "ٱ***"),
        ("محمد", "م***"),
        (GUEST_NAME, ""),
    ],
)
def test_who_is_the_first_letter_in_capitals_or_empty(name: str, who: str) -> None:
    assert who_of(name) == who


async def test_the_feed_has_the_format_the_kinds_and_the_order(
    sessionmaker: async_sessionmaker,
) -> None:
    game_id = await _users(sessionmaker)
    await _play(sessionmaker, game_id, 1, NOW - timedelta(minutes=50), "a", videos_count=2)
    await _play(sessionmaker, game_id, 2, NOW - timedelta(minutes=40), "b", tries_count=3)
    await _play(sessionmaker, game_id, 3, NOW - timedelta(minutes=30), "c", discount_pct=50)
    await _spin(sessionmaker, 4, NOW - timedelta(minutes=20), "d", 70)
    await _play(sessionmaker, game_id, 5, NOW - timedelta(minutes=10), "e", deck_sold=2)
    await _play(sessionmaker, game_id, 1, NOW - timedelta(minutes=5), "empty")  # nothing won
    await _spin(sessionmaker, 2, NOW - timedelta(minutes=4), "zero", 0)  # an empty sector
    assert await _feed(sessionmaker, NOW) == [
        {"who": "", "kind": "keys", "n": 2},
        {"who": "М***", "kind": "stars", "n": 70},
        {"who": "К***", "kind": "discount", "n": 50},
        {"who": "B***", "kind": "tries", "n": 3},
        {"who": "А***", "kind": "videos", "n": 2},
    ]


async def test_fewer_than_five_wins_are_no_feed(sessionmaker: async_sessionmaker) -> None:
    game_id = await _users(sessionmaker)
    for i in range(4):
        await _play(sessionmaker, game_id, 1, NOW - timedelta(minutes=i), f"f{i}", videos_count=1)
    assert await _feed(sessionmaker, NOW) == []
    await _play(sessionmaker, game_id, 1, NOW, "f9", videos_count=1)
    feed_module.reset()
    assert len(await _feed(sessionmaker, NOW)) == 5


async def test_only_the_last_three_days_count_and_no_more_than_twenty(
    sessionmaker: async_sessionmaker,
) -> None:
    game_id = await _users(sessionmaker)
    for i in range(4):  # four fresh ones and one just too old: five wins only with the old one
        await _play(sessionmaker, game_id, 1, NOW - timedelta(hours=i), f"n{i}", videos_count=1)
    await _play(sessionmaker, game_id, 1, NOW - timedelta(days=3, minutes=1), "old", videos_count=9)
    assert await _feed(sessionmaker, NOW) == []
    for i in range(25):
        await _play(
            sessionmaker, game_id, 2, NOW - timedelta(days=2, minutes=i), f"m{i}", videos_count=7
        )
    feed_module.reset()
    feed = await _feed(sessionmaker, NOW)
    assert len(feed) == 20 and [e["n"] for e in feed[:4]] == [1, 1, 1, 1]
    assert all(e["n"] != 9 for e in feed)


async def test_the_feed_is_built_once_a_minute(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    game_id = await _users(sessionmaker)
    await _five(sessionmaker, game_id)
    calls: list[int] = []
    real = GameRepo.winners_since

    async def counted(self: GameRepo, since: datetime, limit: int) -> list:
        calls.append(1)
        return await real(self, since, limit)

    monkeypatch.setattr(GameRepo, "winners_since", counted)
    first = await _feed(sessionmaker, NOW)
    await _play(sessionmaker, game_id, 2, NOW, "late", videos_count=9)
    assert await _feed(sessionmaker, NOW + timedelta(seconds=30)) == first
    assert len(calls) == 1
    fresh = await _feed(sessionmaker, NOW + CACHE_TTL + timedelta(seconds=1))
    assert len(calls) == 2 and fresh[0] == {"who": "B***", "kind": "videos", "n": 9}


async def test_the_state_carries_the_feed_without_ids_names_or_times(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    game_id = await _users(sessionmaker)
    await _five(sessionmaker, game_id)
    await _play(sessionmaker, game_id, 4, NOW - timedelta(minutes=1), "ivanova", videos_count=1)
    state = await (await web.get("/api/state", headers=auth(PLAYER))).json()
    assert len(state["wins_feed"]) == 6
    check(state, "ServerState")
    assert "recent_wins" not in state  # the page shows the feed: the old list is not even read
    assert state["wins_feed"][0] == {"who": "М***", "kind": "videos", "n": 1}
    assert all(set(entry) == {"who", "kind", "n"} for entry in state["wins_feed"])
    text = json.dumps(state["wins_feed"], ensure_ascii=False)
    for secret in ("Иванова", "user_4", "1000004", "1000001", "Анна", str(NOW.year)):
        assert secret not in text


async def test_without_the_new_game_there_is_no_feed_and_recent_wins_stay(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id = await _users(sessionmaker)
    await _five(sessionmaker, game_id)
    state = await (await web.get("/api/state", headers=auth(PLAYER))).json()
    assert "wins_feed" not in state
    assert state["recent_wins"][0] == {"who": "А***", "product_name": "5 видео"}
    assert len(state["recent_wins"]) == 5

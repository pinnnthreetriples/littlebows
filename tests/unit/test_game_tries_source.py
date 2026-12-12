"""Won and bought tries apart: a play spends the day's free try, then a won one, then a bought one,
records which, and the player sees one balance; the migration moves the old balances to the won
tries; the owner's averages count the chain of won tries."""

import asyncio
import sqlite3
from contextlib import closing
from datetime import UTC
from pathlib import Path

import pytest

from shop_bot.db.models.games import GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games import play as play_module
from shop_bot.services.games.economics import economics
from shop_bot.services.games.play import NoTries, play
from shop_bot.services.games.view import play_json, state
from shop_bot.services.user_admin import give_tries
from tests.unit.test_games_play import NOW, USER, _rng, _setup
from tests.unit.test_migrations import _migrate

BEFORE, AFTER = "s4videosource", "t1triessource"


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())


async def _balances(uow: Uow) -> tuple[int, int]:
    user = await uow.users.get(USER)
    assert user is not None
    await uow.refresh(user)
    return user.bonus_tries, user.game_tries


async def _source(uow: Uow, play_id: int) -> str:
    row = await uow.games.play_by_id(play_id)
    assert row is not None
    return row.source


async def test_a_play_spends_free_then_won_then_bought(uow: Uow) -> None:
    game_id, _ = await _setup(uow, tries=1)
    await uow.users.add_tries(USER, 2, bonus=True)
    await uow.commit()
    sources = []
    for n in range(4):
        result = await play(uow, USER, game_id, f"r{n}", NOW, _rng(), tz=UTC)
        sources.append(await _source(uow, result.play_id))
    assert sources == ["free", "bonus", "bonus", "bought"]
    assert await _balances(uow) == (0, 0)
    with pytest.raises(NoTries):
        await play(uow, USER, game_id, "r9", NOW, _rng(), tz=UTC)
    stats = (await uow.games.stats())[game_id]
    assert (stats.free_plays, stats.bonus_plays, stats.bought_plays) == (1, 2, 1)
    assert (stats.free_videos, stats.bonus_videos, stats.bought_videos) == (2, 4, 2)


async def test_take_try_tells_which_it_took(uow: Uow) -> None:
    await _setup(uow, tries=1)
    await uow.users.add_tries(USER, 1, bonus=True)
    assert await uow.users.take_try(USER) == "bonus"
    assert await uow.users.take_try(USER) == "bought"
    assert await uow.users.take_try(USER) is None


async def test_the_player_sees_won_and_bought_as_one_balance(uow: Uow) -> None:
    game_id, _ = await _setup(uow, tries=2)
    assert await give_tries(uow, USER, 3) == 5  # an admin's gift counts as won
    await uow.commit()
    assert await _balances(uow) == (3, 2)
    body = await state(uow, USER, NOW)
    assert body["tries"]["balance"] == 5
    assert set(body) == {
        "games",
        "tries",
        "reminder",
        "recent_wins",
        "keys",
        "stars",
        "room",
        "spin_price",
        "topup",
        "won_total",
    }
    assert set(body["tries"]) == {"balance", "price_cents", "price_stars", "packs"}
    game = next(g for g in body["games"] if g["id"] == game_id)
    prize = game["tiers"][0]["prizes"][0]
    assert set(prize) == {
        "id",
        "videos",
        "tries",
        "discount",
        "name",
        "price_cents",
        "chance",
        "rarity",
    }
    assert prize["price_cents"] == 200
    result = await play(uow, USER, game_id, "r1", NOW, _rng(), tz=UTC)
    assert (await play_json(uow, result))["tries"] == 5  # the free try was spent


async def test_the_migration_moves_every_balance_to_the_won_tries(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.executemany(
            "INSERT INTO users (id, first_name, blocked, game_tries) VALUES (?, 'a', 0, ?)",
            [(1, 4), (2, 0)],
        )
        conn.executemany(
            "INSERT INTO game_plays (user_id, game_id, tier_id, free, day, request_id, result) "
            "VALUES (1, 1, 1, ?, ?, ?, '{}')",
            [(1, "2026-11-01", "f"), (0, None, "p")],
        )
    await asyncio.to_thread(_migrate, url, AFTER)
    with closing(sqlite3.connect(db)) as conn:
        users = conn.execute("SELECT id, bonus_tries, game_tries FROM users ORDER BY id").fetchall()
        plays = conn.execute("SELECT request_id, source FROM game_plays ORDER BY id").fetchall()
        indexes = {row[1] for row in conn.execute("PRAGMA index_list(game_plays)")}
    assert users == [(1, 4, 0), (2, 0, 0)]
    assert plays == [("f", "free"), ("p", "bonus")]
    assert {"ix_game_plays_user_created", "uq_game_plays_free_day"} <= indexes


def _prize(videos: int, tries: int, weight: int) -> GamePrize:
    return GamePrize(videos_count=videos, tries_count=tries, weight=weight)


def test_the_averages_count_the_chain_of_won_tries() -> None:
    e = economics([_prize(2, 0, 1), _prize(0, 1, 1), _prize(0, 0, 2)])
    assert (e.videos_per_play, e.tries_per_play) == (0.5, 0.25)
    assert e.videos_per_free_try == pytest.approx(0.5 / 0.75) and not e.endless
    plain = economics([_prize(1, 0, 3), _prize(0, 0, 1)])
    assert plain.videos_per_free_try == plain.videos_per_play == 0.75


def test_a_chain_that_never_ends_is_flagged() -> None:
    e = economics([_prize(1, 0, 1), _prize(0, 2, 1)])
    assert e.tries_per_play == 1.0 and e.endless and e.videos_per_free_try is None
    assert economics([]) == economics([_prize(3, 0, 0)])
    assert economics([]).videos_per_free_try == 0.0

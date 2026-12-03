"""A play keeps what it won: editing or deleting the prize later never renames an old win, in the
player's result nor in the owner's lists; the migration names the plays so far the same way."""

import asyncio
import sqlite3
from contextlib import closing
from datetime import UTC
from pathlib import Path

import pytest

from shop_bot.repos.span import ALL_TIME
from shop_bot.repos.uow import Uow
from shop_bot.services.games import play as play_module
from shop_bot.services.games.play import play
from shop_bot.services.games.view import play_json
from tests.unit.test_games_play import NOW, USER, _rng, _setup
from tests.unit.test_migrations import _migrate

BEFORE, AFTER = "t4supportsimple", "t4prizesnapshot"


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())


async def _won(uow: Uow, title: str | None = None) -> int:
    """One free play of a wheel whose only prize is 1 video (named `title`): the play's id."""
    game_id, tier_id = await _setup(uow, prizes=((1, 1),))
    prize = (await uow.games.prizes(tier_id))[0]
    prize.title, prize.titles = title, {"en": f"{title} (en)"} if title else {}
    await uow.commit()
    return (await play(uow, USER, game_id, "r1", NOW, _rng(), tz=UTC)).play_id


async def _name(uow: Uow, play_id: int) -> str:
    row = await uow.games.play_by_id(play_id)
    assert row is not None
    return (await play_json(uow, await play_module.result_of(uow, row)))["product_name"]


async def test_a_win_keeps_its_name_after_the_prize_is_edited(uow: Uow) -> None:
    play_id = await _won(uow)
    assert await _name(uow, play_id) == "1 видео"
    row = await uow.games.play_by_id(play_id)
    assert row is not None and row.prize_id is not None
    prize = await uow.games.prize(row.prize_id)
    assert prize is not None
    prize.videos_count, prize.tries_count, prize.title = 0, 3, "Супер"
    await uow.commit()
    assert await _name(uow, play_id) == "1 видео"  # not «Супер» nor «🎟 Попытки ×3»
    rows = await uow.stat_lists.plays(ALL_TIME, None, None, 10, 0)
    assert [(r.videos, r.tries, r.prize) for r in rows] == [(1, 0, None)]


async def test_an_own_name_is_kept_as_it_was_won(uow: Uow) -> None:
    play_id = await _won(uow, "Сюрприз")
    row = await uow.games.play_by_id(play_id)
    assert row is not None and row.prize_id is not None and row.order_id is not None
    assert (row.prize_title, row.prize_titles) == ("Сюрприз", {"en": "Сюрприз (en)"})
    await uow.games.delete_prize(row.prize_id)
    await uow.commit()
    assert await _name(uow, play_id) == "Сюрприз"
    card = await uow.order_cards.card(row.order_id)
    assert card is not None and card.play is not None and card.play.prize == "Сюрприз"


async def test_the_migration_names_old_plays_by_what_they_won(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (1, 'a', 0)")
        tier = conn.execute("SELECT id FROM game_tiers LIMIT 1").fetchone()[0]
        conn.executemany(
            "INSERT INTO game_prizes (id, tier_id, videos_count, tries_count, weight, paid_weight,"
            " title, titles) VALUES (?, ?, ?, ?, 1, 1, ?, ?)",
            [(901, tier, 1, 0, "Сюрприз", '{"en": "Surprise"}'), (902, tier, 0, 3, "Супер", "{}")],
        )
        conn.executemany(  # the second play won 1 video; its prize is 3 tries now
            "INSERT INTO game_plays (user_id, game_id, tier_id, prize_id, videos_count, free,"
            " request_id, result) VALUES (1, 1, ?, ?, 1, 0, ?, '{}')",
            [(tier, 901, "same"), (tier, 902, "edited"), (tier, 999, "gone")],
        )
    await asyncio.to_thread(_migrate, url, AFTER)
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute(
            "SELECT request_id, prize_title, prize_titles FROM game_plays ORDER BY id"
        ).fetchall()
    assert rows == [
        ("same", "Сюрприз", '{"en": "Surprise"}'),
        ("edited", None, "{}"),
        ("gone", None, "{}"),
    ]

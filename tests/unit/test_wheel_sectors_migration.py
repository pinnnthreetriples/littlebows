"""w2wheelsectors: the wheel gets «Скидка 25%», «Скидка 50%» and «5 видео», and their weight comes
out of «Пусто» alone — every other sector, every other game and every setting stays as it was."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from shop_bot.db.models.games import GamePrize
from shop_bot.services.games import policy
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "w1wheeldiscount", "w2wheelsectors"
WHEEL = (
    "SELECT game_tiers.id FROM game_tiers JOIN games ON games.id = game_tiers.game_id "
    "WHERE games.kind = 'wheel'"
)
# (videos, tries, discount, weight, paid_weight) of the wheel, in the order of the ids
SECTORS = (
    "SELECT p.videos_count, p.tries_count, p.discount_pct, p.weight, p.paid_weight "
    "FROM game_prizes p JOIN game_tiers t ON t.id = p.tier_id JOIN games g ON g.id = t.game_id "
    "WHERE g.kind = 'wheel' ORDER BY p.id"
)
OTHERS = (
    "SELECT p.* FROM game_prizes p JOIN game_tiers t ON t.id = p.tier_id "
    "JOIN games g ON g.id = t.game_id WHERE g.kind <> 'wheel' ORDER BY p.id"
)
# the owner's wheel: «Пусто», 1 видео, +1 попытка, +3 попытки
OWNERS = ((0, 0, 0, 40, 40), (1, 0, 0, 5, 5), (0, 1, 0, 50, 50), (0, 3, 0, 5, 5))
NEW = ((0, 0, 25, 8, 8), (0, 0, 50, 3, 3), (5, 0, 0, 1, 1))


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


async def _base(tmp_path: Path, wheel: tuple[tuple[int, ...], ...]) -> Path:
    """A base before the migration whose wheel has exactly these sectors."""
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        tier = conn.execute(WHEEL).fetchone()[0]
        conn.execute("DELETE FROM game_prizes WHERE tier_id = ?", (tier,))
        conn.executemany(
            "INSERT INTO game_prizes (tier_id, videos_count, tries_count, discount_pct, weight, "
            "paid_weight, titles) VALUES (?, ?, ?, ?, ?, ?, '{}')",
            [(tier, *row) for row in wheel],
        )
    return db


async def _upgrade(db: Path) -> None:
    await asyncio.to_thread(_migrate, _url(db), THIS)


async def test_the_owners_wheel_gets_three_sectors_out_of_the_empty_one(tmp_path: Path) -> None:
    db = await _base(tmp_path, OWNERS)
    others, settings = _rows(db, OTHERS), _rows(db, "SELECT * FROM settings ORDER BY 1")
    await _upgrade(db)
    await asyncio.to_thread(_migrate, _url(db), "head")  # a second run adds nothing more
    assert _rows(db, SECTORS) == [(0, 0, 0, 28, 28), *OWNERS[1:], *NEW]
    for column in (3, 4):  # the weights still sum to 100: the other chances did not move
        assert sum(row[column] for row in _rows(db, SECTORS)) == 100
    assert _rows(db, OTHERS) == others
    assert _rows(db, "SELECT * FROM settings ORDER BY 1") == settings
    assert _rows(db, "PRAGMA foreign_key_check") == []


async def test_a_sector_the_owner_already_has_is_not_added_again(tmp_path: Path) -> None:
    db = await _base(tmp_path, (*OWNERS, (0, 0, 25, 20, 0), (5, 0, 0, 2, 2)))
    await _upgrade(db)
    # only «Скидка 50%» is new, so only its 3 leave «Пусто»
    assert _rows(db, SECTORS) == [
        (0, 0, 0, 37, 37),
        *OWNERS[1:],
        (0, 0, 25, 20, 0),
        (5, 0, 0, 2, 2),
        (0, 0, 50, 3, 3),
    ]


async def test_an_empty_sector_too_small_to_pay_keeps_its_weight(tmp_path: Path) -> None:
    db = await _base(tmp_path, ((0, 0, 0, 12, 30), (1, 0, 0, 5, 5)))
    await _upgrade(db)
    # 12 is not more than the 12 added: the weight stays; the bought tries' 30 pays
    assert _rows(db, SECTORS) == [(0, 0, 0, 12, 18), (1, 0, 0, 5, 5), *NEW]


async def test_a_wheel_without_an_empty_sector_only_gets_the_sectors(tmp_path: Path) -> None:
    db = await _base(tmp_path, OWNERS[1:])
    await _upgrade(db)
    assert _rows(db, SECTORS) == [*OWNERS[1:], *NEW]


async def test_a_base_without_the_wheel_is_left_alone(tmp_path: Path) -> None:
    db = await _base(tmp_path, ())
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "DELETE FROM game_tiers WHERE game_id IN (SELECT id FROM games WHERE kind = 'wheel')"
        )
        conn.execute("DELETE FROM games WHERE kind = 'wheel'")
    prizes = _rows(db, "SELECT * FROM game_prizes ORDER BY id")
    await _upgrade(db)
    assert _rows(db, "SELECT * FROM game_prizes ORDER BY id") == prizes


async def test_five_videos_come_out_with_a_bought_try_only(tmp_path: Path) -> None:
    db = await _base(tmp_path, OWNERS)
    await _upgrade(db)
    prizes = [
        GamePrize(videos_count=v, tries_count=t, discount_pct=d, weight=w, paid_weight=p)
        for v, t, d, w, p in _rows(db, SECTORS)
    ]
    caps = policy.Caps(week_videos=1)  # the shop's weekly limit of videos per player
    free = policy.odds(prizes, policy.Standing(source="free"), caps)
    # «5 видео» is over the limit: its 1 goes back to «Пусто»; the discounts keep 8 and 3
    assert free.weights == (29, 5, 50, 5, 8, 3, 0)
    bought = policy.odds(prizes, policy.Standing(source=policy.BOUGHT), caps)
    assert bought.weights == (28, 5, 50, 5, 8, 3, 1)

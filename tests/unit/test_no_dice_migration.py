"""zp1nodice: «Кости» leave the database where nobody played them; where somebody did, the game stays
closed and hidden, and not a row of the players' history changes. The games screen no longer
promises them."""

import asyncio
import importlib.util
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from types import ModuleType

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from shop_bot.services.i18n import catalog
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "zo1gameprize", "zp1nodice"
MIGRATION = ALEMBIC_INI.parent / "alembic" / "versions" / "zp1nodice_dice_removed.py"
MANUAL = {"text": "Mein eigener Text", "entities": [], "manual": True}
SHIPPED = {"text": "Shipped old text", "entities": []}
OWN = 90  # an old tier of the dice themselves
HISTORY = ("game_plays", "won_discounts", "orders", "users")


def _module() -> ModuleType:
    spec = importlib.util.spec_from_file_location("no_dice_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


MODULE = _module()


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _rows(db: Path, sql: str, *args: object) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql, args).fetchall()


def _write(db: Path, sql: str, *args: object) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(sql, args)


async def _db(tmp_path: Path) -> tuple[Path, int, int]:
    """A shop before the migration: the dice open, with an old tier and a prize of their own, and a
    play of the wheel. Returns (the base, the wheel's id, the dice's)."""
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    _write(db, "UPDATE games SET enabled = 1")
    ids = dict(_rows(db, "SELECT kind, id FROM games"))
    _write(db, "INSERT INTO users (id, first_name, blocked) VALUES (1, 'a', 0)")
    _write(
        db,
        "INSERT INTO game_tiers (id, game_id, level, title, enabled) VALUES (?, ?, 9, 'Старый', 1)",
        OWN,
        ids["dice"],
    )
    _write(db, "INSERT INTO game_prizes (tier_id, videos_count, weight) VALUES (?, 3, 5)", OWN)
    _play(db, ids["wheel"], "wheel")
    return db, ids["wheel"], ids["dice"]


def _play(db: Path, game: int, request: str, tier: int | None = None) -> None:
    _write(
        db,
        "INSERT INTO game_plays (user_id, game_id, tier_id, free, request_id, result, videos_count)"
        " VALUES (1, ?, ?, 0, ?, '{\"dice\": [2, 3]}', 2)",
        game,
        tier,
        request,
    )


def _history(db: Path) -> dict[str, list[tuple]]:
    return {table: _rows(db, f"SELECT * FROM {table} ORDER BY id") for table in HISTORY}  # noqa: S608 - fixed names


async def _downgrade(db: Path) -> None:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)


async def test_a_game_nobody_played_goes_with_its_own_tiers(tmp_path: Path) -> None:
    db, wheel, dice = await _db(tmp_path)
    pool = _rows(db, "SELECT * FROM game_tiers WHERE game_id = ?", wheel)
    before = _history(db)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert [k for (k,) in _rows(db, "SELECT kind FROM games ORDER BY sort")] == [
        "wheel",
        "mines",
        "reels",
    ]
    assert _rows(db, "SELECT id FROM game_tiers WHERE game_id = ?", dice) == []
    assert _rows(db, "SELECT id FROM game_prizes WHERE tier_id = ?", OWN) == []
    assert _rows(db, "SELECT * FROM game_tiers WHERE game_id = ?", wheel) == pool
    assert _history(db) == before and _rows(db, "PRAGMA foreign_key_check") == []
    await _downgrade(db)
    assert _rows(db, "SELECT title, enabled, sort FROM games WHERE kind = 'dice'") == [
        ("Кости", 0, 2)
    ]
    assert _history(db) == before


@pytest.mark.parametrize("of", ["play", "tier", "discount"])
async def test_history_keeps_the_game_closed_and_nothing_else_changes(
    tmp_path: Path, of: str
) -> None:
    """A play of the game, a play on its old tier, a discount won in it: each is enough."""
    db, wheel, dice = await _db(tmp_path)
    if of == "play":
        _play(db, dice, "dice")
    elif of == "tier":
        _play(db, wheel, "tier", tier=OWN)
    else:
        _write(
            db,
            "INSERT INTO won_discounts (user_id, game_id, percent, won_at)"
            " VALUES (1, ?, 25, '2026-11-20 10:00:00')",
            dice,
        )
    others = "SELECT * FROM games WHERE kind != 'dice' ORDER BY id"
    before, games = _history(db), _rows(db, others)
    for _ in range(2):  # a second run changes nothing
        await asyncio.to_thread(_migrate, _url(db), THIS)
        assert _rows(db, "SELECT id, title, enabled FROM games WHERE kind = 'dice'") == [
            (dice, "Кости", 0)
        ]
        assert _history(db) == before and _rows(db, others) == games
        assert len(_rows(db, "SELECT id FROM game_prizes WHERE tier_id = ?", OWN)) == 1
    await _downgrade(db)
    assert _history(db) == before
    assert _rows(db, "SELECT id, enabled FROM games WHERE kind = 'dice'") == [(dice, 0)]


def _screen(db: Path) -> tuple[str, dict]:
    [(text, texts)] = _rows(db, """SELECT text, texts FROM screens WHERE "key" = 'games'""")
    return text, json.loads(texts)


@pytest.mark.parametrize(
    ("text", "entities", "after"),
    [
        (MODULE.OLD, "[]", MODULE.NEW),
        ("Мои игры", "[]", "Мои игры"),
        (MODULE.OLD, '[{"type": "bold", "offset": 0, "length": 2}]', MODULE.OLD),
    ],
)
async def test_the_games_screen_is_rewritten_only_while_it_is_the_default(
    tmp_path: Path, text: str, entities: str, after: str
) -> None:
    db, _, _ = await _db(tmp_path)
    texts = {"en": SHIPPED, "de": MANUAL}
    _write(db, """DELETE FROM screens WHERE "key" = 'games'""")
    _write(
        db,
        """INSERT INTO screens ("key", title, text, entities, texts) VALUES ('games', 'Игры', ?, ?, ?)""",
        text,
        entities,
        json.dumps(texts),
    )
    await asyncio.to_thread(_migrate, _url(db), THIS)
    changed = after != text
    assert _screen(db) == (after, {"de": MANUAL} if changed else texts)
    await _downgrade(db)
    assert _screen(db)[0] == text


def test_the_frozen_text_is_the_shipped_one() -> None:
    assert seed_data.SCREENS["games"]["text"] == MODULE.NEW
    for lang in ("en", "uk", "ar"):
        assert catalog(lang)["screens"]["games"], lang

"""The newbies' scenarios migration only adds: tables, two columns, three scenarios and the
prizes of tries in the wheel and the mines."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

THIS = "u7scenarios"


def _before() -> str:
    scripts = ScriptDirectory.from_config(Config(str(ALEMBIC_INI)))
    before = scripts.get_revision(THIS).down_revision
    assert isinstance(before, str)
    return before


def _tries(db: sqlite3.Connection) -> list[tuple[str, int, int, int]]:
    return db.execute(
        "SELECT games.kind, game_prizes.tries_count, game_prizes.weight, game_prizes.paid_weight "
        "FROM game_prizes JOIN game_tiers ON game_tiers.id = game_prizes.tier_id "
        "JOIN games ON games.id = game_tiers.game_id WHERE game_prizes.tries_count > 0 "
        "ORDER BY games.kind, game_prizes.tries_count"
    ).fetchall()


async def test_upgrade_adds_scenarios_and_try_prizes_and_keeps_the_rest(tmp_path: Path) -> None:
    path = tmp_path / "shop.db"
    url = f"sqlite+aiosqlite:///{path}"
    await asyncio.to_thread(_migrate, url, _before())
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO users (id, first_name, blocked) VALUES (1, 'a', 0)")
        db.execute(
            "INSERT INTO game_plays (user_id, game_id, tier_id, free, request_id, result) "
            "VALUES (1, 1, 1, 1, 'r1', '{}')"
        )
        prizes_before = db.execute("SELECT * FROM game_prizes ORDER BY id").fetchall()
    await asyncio.to_thread(_migrate, url, THIS)
    # a second run changes nothing (not to the head: w2wheelsectors reweighs the wheel's «Пусто»)
    await asyncio.to_thread(_migrate, url, THIS)
    with closing(sqlite3.connect(path)) as db:
        scenarios = db.execute("SELECT title, steps, enabled FROM newbie_scenarios").fetchall()
        assert [(t, e) for t, _, e in scenarios] == [
            ("Сценарий А", 1),
            ("Сценарий Б", 1),
            ("Сценарий В", 0),
        ]
        assert _tries(db) == [
            ("mines", 1, 1, 1),
            ("mines", 3, 1, 1),
            ("wheel", 1, 1, 1),
            ("wheel", 3, 1, 1),
        ]
        old = db.execute("SELECT * FROM game_prizes ORDER BY id").fetchall()[: len(prizes_before)]
        assert [row[:4] for row in old] == [row[:4] for row in prizes_before]
        assert db.execute("SELECT scenario_run_id FROM game_plays").fetchall() == [(None,)]
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []


async def test_a_game_that_has_a_try_prize_gets_no_second_one(tmp_path: Path) -> None:
    path = tmp_path / "shop.db"
    url = f"sqlite+aiosqlite:///{path}"
    await asyncio.to_thread(_migrate, url, _before())
    with closing(sqlite3.connect(path)) as db, db:
        tier = db.execute(
            "SELECT game_tiers.id FROM game_tiers JOIN games ON games.id = game_tiers.game_id "
            "WHERE games.kind = 'wheel'"
        ).fetchone()[0]
        db.execute(
            "INSERT INTO game_prizes (tier_id, videos_count, tries_count, weight, paid_weight, "
            "titles) VALUES (?, 0, 1, 9, 9, '{}')",
            (tier,),
        )
    await asyncio.to_thread(_migrate, url, THIS)
    with closing(sqlite3.connect(path)) as db:
        wheel = [row for row in _tries(db) if row[0] == "wheel"]
    assert wheel == [("wheel", 1, 9, 9), ("wheel", 3, 1, 1)]


async def test_downgrade_drops_what_it_added(tmp_path: Path) -> None:
    from alembic import command

    path = tmp_path / "shop.db"
    url = f"sqlite+aiosqlite:///{path}"
    await asyncio.to_thread(_migrate, url, THIS)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, _before())
    with closing(sqlite3.connect(path)) as db:
        tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        columns = {r[1] for r in db.execute("PRAGMA table_info(game_plays)")}
    assert "newbie_runs" not in tables and "newbie_scenarios" not in tables
    assert "scenario_run_id" not in columns

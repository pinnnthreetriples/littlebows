"""An upgrade that fails halfway leaves the database as it was before it (alembic/env.py)."""

import os
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy.exc import OperationalError

from shop_bot.db.migrate import ALEMBIC_INI

ADD_COLUMN = 'op.add_column("users", sa.Column("probe", sa.Integer(), server_default="0"))'
RECREATE_USERS = """with op.batch_alter_table("users", recreate="always") as batch:
        batch.add_column(sa.Column("probe", sa.Integer(), server_default="0"))"""
DATA_AND_TABLE = """op.execute("UPDATE users SET first_name = 'changed'")
    op.create_table("probes", sa.Column("id", sa.Integer(), primary_key=True))"""
FAILS = 'op.execute("INSERT INTO no_such_table VALUES (1)")'


@pytest.fixture
def live(tmp_path: Path) -> Path:
    """A database at head with a user and a row that ON DELETE CASCADE ties to them."""
    path = tmp_path / "bot.db"
    command.upgrade(_config(path), "head")
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO users (id, first_name, blocked) VALUES (5, 'u', 0)")
        db.execute("INSERT INTO game_gifts (user_id, kind, spent) VALUES (5, 'super', 1)")
    return path


def _config(db: Path, versions: Path | None = None) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db.as_posix()}")
    if versions is not None:
        ours = ALEMBIC_INI.parent / "alembic" / "versions"
        config.set_main_option("version_locations", os.pathsep.join([str(ours), str(versions)]))
    return config


def _pending(folder: Path, *bodies: str) -> Path:
    """Migrations `probe0`, `probe1`… after our head, each doing what its body says."""
    folder.mkdir(exist_ok=True)
    down = ScriptDirectory.from_config(Config(str(ALEMBIC_INI))).get_current_head()
    for number, body in enumerate(bodies):
        (folder / f"probe{number}.py").write_text(
            "import sqlalchemy as sa\nfrom alembic import op\n\n"
            f'revision = "probe{number}"\ndown_revision = "{down}"\n\n\n'
            f"def upgrade() -> None:\n    {body}\n",
            encoding="utf-8",
        )
        down = f"probe{number}"
    return folder


def _dump(db: Path) -> list[str]:
    """The schema, every row and the revision."""
    with closing(sqlite3.connect(db)) as conn:
        return list(conn.iterdump())


def _one(db: Path, query: str) -> object:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(query).fetchone()[0]


@pytest.mark.parametrize(
    "change", [ADD_COLUMN, RECREATE_USERS, DATA_AND_TABLE], ids=["add", "batch", "data"]
)
def test_a_migration_that_fails_halfway_changes_nothing(live: Path, change: str) -> None:
    before = _dump(live)
    versions = _pending(live.parent / "broken", f"{change}\n    {FAILS}")

    with pytest.raises(OperationalError, match="no_such_table"):
        command.upgrade(_config(live, versions), "head")
    assert _dump(live) == before

    fixed = _pending(live.parent / "fixed", change)  # the next deploy brings it corrected
    command.upgrade(_config(live, fixed), "head")
    assert _one(live, "SELECT version_num FROM alembic_version") == "probe0"


def test_the_second_of_two_migrations_takes_the_first_back(live: Path) -> None:
    """The backup and the old code know the revision before the deploy, not one in the middle."""
    before = _dump(live)
    versions = _pending(live.parent / "broken", ADD_COLUMN, f"{DATA_AND_TABLE}\n    {FAILS}")

    with pytest.raises(OperationalError, match="no_such_table"):
        command.upgrade(_config(live, versions), "head")
    assert _dump(live) == before

    fixed = _pending(live.parent / "fixed", ADD_COLUMN, DATA_AND_TABLE)
    command.upgrade(_config(live, fixed), "head")
    assert _one(live, "SELECT version_num FROM alembic_version") == "probe1"
    assert _one(live, "SELECT probe FROM users") == 0


def test_recreating_users_keeps_the_rows_that_cascade_from_them(live: Path) -> None:
    """DROP TABLE users deletes them when foreign keys are on, and a migration cannot turn the
    keys off inside its transaction: they must be off on this connection."""
    versions = _pending(
        live.parent / "versions",
        f"{RECREATE_USERS}\n"
        '    if op.get_bind().exec_driver_sql("PRAGMA foreign_keys").scalar():\n'
        '        raise RuntimeError("foreign keys are on")',
    )

    command.upgrade(_config(live, versions), "head")

    assert _one(live, "SELECT count(*) FROM game_gifts") == 1
    with closing(sqlite3.connect(live)) as db:
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []

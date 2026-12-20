"""An upgrade of an empty SQLite file starts from a copy of the same revision, or of the nearest
one below it, that this test process already migrated: each migration runs once per process,
not once per test. Anything else (a file with data, a downgrade, `sql=True`) runs as it is."""

from collections.abc import Callable
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.script import Script, ScriptDirectory
from sqlalchemy.engine import make_url

from shop_bot.db.migrate import ALEMBIC_INI
from tests.db_template import backup

Upgrade = Callable[..., None]


def cached(folder: Path, real: Upgrade = command.upgrade) -> Upgrade:
    script = ScriptDirectory.from_config(Config(str(ALEMBIC_INI)))

    def upgrade(config: Config, revision: str, *args: object, **kwargs: object) -> None:
        target = _empty_file(config)
        found = _single(script, revision)
        if args or kwargs or target is None or found is None:
            real(config, revision, *args, **kwargs)
            return
        start = next((r for r in _below(script, found) if (folder / r.revision).exists()), None)
        if start is not None:
            backup(folder / start.revision, target)
        if start is not found:
            real(config, found.revision)
            backup(target, folder / found.revision)

    return upgrade


def _empty_file(config: Config) -> Path | None:
    if config.attributes:
        return None
    url = make_url(config.get_main_option("sqlalchemy.url") or "")
    if not url.drivername.startswith("sqlite") or url.database in (None, "", ":memory:"):
        return None
    path = Path(str(url.database))
    return path if not path.exists() or path.stat().st_size == 0 else None


def _single(script: ScriptDirectory, revision: str) -> Script | None:
    try:
        found = script.get_revisions(revision)
    except Exception:  # relative or unknown revisions: alembic itself says what is wrong
        return None
    return found[0] if len(found) == 1 and isinstance(found[0], Script) else None


def _below(script: ScriptDirectory, top: Script) -> list[Script]:
    """`top` and the revisions straight below it, down to the first merge: from a copy of any
    of them alembic applies the same migrations, in the same order, as from an empty file."""
    chain = [top]
    while not chain[-1].is_merge_point and chain[-1].down_revision is not None:
        down = script.get_revision(str(chain[-1].down_revision))
        if down is None:
            break
        chain.append(down)
    return chain

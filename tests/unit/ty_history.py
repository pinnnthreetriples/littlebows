"""The default texts and labels as they were before y4typograph (the «ты» wording, «Колесо удачи»):
the frozen values of the older migrations are compared with today's seed through `before`."""

import importlib.util
from pathlib import Path
from types import ModuleType

from shop_bot.db.migrate import ALEMBIC_INI

_FILE = (
    ALEMBIC_INI.parent / "alembic" / "versions" / "y4typograph_ty_register_game_name_prize_text.py"
)


def _load() -> ModuleType:
    spec = importlib.util.spec_from_file_location("ty_history_migration", Path(_FILE))
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


_MODULE = _load()
_BACK = {new: old for old, new, _ in _MODULE.TEXTS.values()}
_BACK |= {new: old for _, old, new, _ in _MODULE.BUTTONS}


def before(text: str) -> str:
    """`text` (of today's seed, or a button's label) as the older migrations froze it."""
    return _BACK.get(text, text)

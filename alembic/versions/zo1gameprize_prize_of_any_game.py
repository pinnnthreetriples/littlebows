"""The won video's text names no particular game.

REWRITES A DEFAULT TEXT ONLY WHERE NOBODY HAS TOUCHED IT; deletes nothing else. The message with a
video won in a game said «приз колеса удачи» also when it was won in another game («Сапёр»); it now
says «🎁 Видео твоё — приз из игры. Смотри:».

The Russian text of the screen `game_prize` is changed only while it is still exactly the old
default with no formatting. Its translations that the owner has not written by hand are removed, so
the start-up seed puts in the new shipped ones. Running it again changes nothing. The downgrade puts
the old text back where the new one is still untouched.
"""

import json

import sqlalchemy as sa
from alembic import op

revision = "zo1gameprize"
down_revision = "zn1trykeymoves"
branch_labels = None
depends_on = None

OLD = "🎁 Видео твоё — приз колеса удачи. Смотри:"
NEW = "🎁 Видео твоё — приз из игры. Смотри:"


def _keep(value: object) -> bool:
    """A translation the owner wrote by hand (or that is not a shipped dict at all) stays."""
    return not isinstance(value, dict) or bool(value.get("manual"))


def _rewrite(old: str, new: str) -> None:
    bind = op.get_bind()
    row = bind.execute(
        sa.text("SELECT id, text, entities, texts FROM screens WHERE \"key\" = 'game_prize'")
    ).first()
    if row is None or row.text != old or json.loads(row.entities or "[]"):
        return
    texts = json.loads(row.texts or "{}")
    if isinstance(texts, dict):
        texts = {lang: value for lang, value in texts.items() if _keep(value)}
    bind.execute(
        sa.text("UPDATE screens SET text = :text, texts = :texts WHERE id = :id"),
        {"text": new, "texts": json.dumps(texts), "id": row.id},
    )


def upgrade() -> None:
    _rewrite(OLD, NEW)


def downgrade() -> None:
    _rewrite(NEW, OLD)

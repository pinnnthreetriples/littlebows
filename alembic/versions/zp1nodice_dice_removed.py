"""The game «Кости» (`dice`) is gone: it was a placeholder and will not be made.

DELETES THE GAME ONLY WHERE NOBODY PLAYED IT. When no play and no won discount refers to the game
or to its own old tiers (unused since every game draws from the wheel's pool), its row in `games`
goes with those tiers and their prizes. When anything does, not a row is deleted: the game stays,
switched off, so its old plays keep their name in the statistics. The code lists and plays only the
games it knows (repos/games.py POOL_KINDS), so such a row is seen and played nowhere. No play,
order, balance or ledger row is deleted or changed in either case.

REWRITES A DEFAULT TEXT ONLY WHERE NOBODY HAS TOUCHED IT: the games screen promised «Скоро — кости и
сапёр», now «Скоро — сапёр». Its Russian text is changed only while it is still exactly the old
default with no formatting; its translations that the owner has not written by hand are removed, so
the start-up seed puts in the new shipped ones. Running it again changes nothing.

The downgrade puts the old text back where the new one is untouched, and the game's row where it was
deleted: switched off, without tiers. A row that was kept stays switched off.
"""

import json

import sqlalchemy as sa
from alembic import op

revision = "zp1nodice"
down_revision = "zo1gameprize"
branch_labels = None
depends_on = None

_LINES = "🎡 Колесо удачи\n\nКаждый день — одна бесплатная попытка, призы — видео из архива. "
OLD = _LINES + "Скоро — кости и сапёр."
NEW = _LINES + "Скоро — сапёр."

_GAME = "SELECT id FROM games WHERE kind = 'dice'"
_TIERS = f"SELECT id FROM game_tiers WHERE game_id IN ({_GAME})"  # noqa: S608 - fixed names
# What says the game was played: any of these keeps it.
_HISTORY = (
    f"SELECT 1 FROM game_plays WHERE game_id IN ({_GAME}) OR tier_id IN ({_TIERS})",  # noqa: S608
    f"SELECT 1 FROM won_discounts WHERE game_id IN ({_GAME})",  # noqa: S608
)


def _keep(value: object) -> bool:
    """A translation the owner wrote by hand (or that is not a shipped dict at all) stays."""
    return not isinstance(value, dict) or bool(value.get("manual"))


def _rewrite(old: str, new: str) -> None:
    bind = op.get_bind()
    row = bind.execute(
        sa.text("SELECT id, text, entities, texts FROM screens WHERE \"key\" = 'games'")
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
    bind = op.get_bind()
    if any(bind.execute(sa.text(f"{sql} LIMIT 1")).first() for sql in _HISTORY):
        op.execute("UPDATE games SET enabled = 0 WHERE kind = 'dice'")
        return
    # Children first: foreign keys are off in a migration, nothing cascades.
    op.execute(f"DELETE FROM game_prizes WHERE tier_id IN ({_TIERS})")  # noqa: S608
    op.execute(f"DELETE FROM game_tiers WHERE game_id IN ({_GAME})")  # noqa: S608
    op.execute("DELETE FROM games WHERE kind = 'dice'")


def downgrade() -> None:
    _rewrite(NEW, OLD)
    op.execute(
        "INSERT INTO games (kind, title, enabled, sort) SELECT 'dice', 'Кости', 0, 2 "
        "WHERE NOT EXISTS (SELECT 1 FROM games WHERE kind = 'dice')"
    )

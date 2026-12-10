"""«🌐 Choose your language · Выберите язык» without the dot: two lines.

REWRITES ONE TEXT, ONLY IF THE OWNER HAS NOT EDITED IT. The language screen's text is changed only
where it is still exactly the shipped one; an edited text is left alone. A translation made for the
old text is marked as made for the new one. Running it again changes nothing; the downgrade puts the
old text back where the new one is still untouched.
"""

import hashlib
import json

from alembic import op
import sqlalchemy as sa

revision = "x2langtext"
down_revision = "x1webaccess"
branch_labels = None
depends_on = None

OLD = "🌐 Choose your language · Выберите язык"
NEW = "🌐 Choose your language\nВыберите язык"


def _hash(text: str, entities: list) -> str:
    """Frozen copy of services/i18n.source_hash: what a translation's "src" names."""
    raw = json.dumps([text, entities or []], sort_keys=True, ensure_ascii=False)
    return hashlib.sha1(raw.encode(), usedforsecurity=False).hexdigest()[:12]


def _swap(old: str, new: str) -> None:
    bind = op.get_bind()
    row = bind.execute(
        sa.text("SELECT id, text, entities, texts FROM screens WHERE \"key\" = 'language'")
    ).first()
    if row is None or row.text != old:
        return
    entities = json.loads(row.entities or "[]")
    old_src, new_src = _hash(old, entities), _hash(new, entities)
    texts = json.loads(row.texts or "{}")
    if isinstance(texts, dict):
        for lang, value in texts.items():
            if isinstance(value, dict) and value.get("src") == old_src:
                texts[lang] = {**value, "src": new_src}
        stored = json.dumps(texts)
    else:  # "null" or "[]": no translations, and they stay as stored
        stored = row.texts
    bind.execute(
        sa.text("UPDATE screens SET text = :text, texts = :texts WHERE id = :id"),
        {"text": new, "texts": stored, "id": row.id},
    )


def upgrade() -> None:
    _swap(OLD, NEW)


def downgrade() -> None:
    _swap(NEW, OLD)

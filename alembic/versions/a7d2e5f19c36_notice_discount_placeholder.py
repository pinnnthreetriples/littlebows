"""notifications: the discount in the text is a {discount} placeholder

The default notification text said «скидка 50%» whatever size the rule's promo code had.
In the text of each notification screen (and its translations) a «50%» now reads {discount},
which the bot replaces with the real size when it sends. The formatting of the text moves along.

Revision ID: a7d2e5f19c36
Revises: f1c6a8d3b905
Create Date: 2026-11-02 12:00:00.000000

"""
import json
import re
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a7d2e5f19c36'
down_revision: Union[str, Sequence[str], None] = 'f1c6a8d3b905'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

PLACEHOLDER = '{discount}'
FIFTY = re.compile(r'(?<![\d.,])(?:50\s?%|%50)(?![\d.,])')


def _utf16(text: str) -> int:
    return len(text.encode('utf-16-le')) // 2


def convert(text: str, entities: list[dict]) -> tuple[str, list[dict]]:
    """`text` with every «50%» turned into the placeholder, `entities` moved to match."""
    moves = [(_utf16(text[: m.start()]), _utf16(PLACEHOLDER) - _utf16(m.group())) for m in FIFTY.finditer(text)]
    if not moves:
        return text, entities
    found = []
    for entity in entities:
        start = entity['offset']
        end = start + entity['length']
        new_start = start + sum(d for at, d in moves if at < start)
        new_end = end + sum(d for at, d in moves if at < end)
        found.append({**entity, 'offset': new_start, 'length': max(1, new_end - new_start)})
    return FIFTY.sub(PLACEHOLDER, text), found


def upgrade() -> None:
    """Upgrade data."""
    conn = op.get_bind()
    rows = conn.execute(sa.text(
        'SELECT s.id, s.text, s.entities, s.texts FROM screens s '
        'JOIN auto_notices n ON n.screen_key = s."key"'
    )).fetchall()
    for screen_id, text, entities, texts in rows:
        entities = json.loads(entities) if isinstance(entities, str) else entities
        texts = json.loads(texts) if isinstance(texts, str) else texts
        text, entities = convert(text or '', entities or [])
        for lang, own in (texts or {}).items():
            own['text'], own['entities'] = convert(own.get('text', ''), own.get('entities', []))
        conn.execute(
            sa.text('UPDATE screens SET text = :text, entities = :entities, texts = :texts WHERE id = :id'),
            {'text': text, 'entities': json.dumps(entities), 'texts': json.dumps(texts or {}), 'id': screen_id},
        )


def downgrade() -> None:
    """The placeholders stay: they still work, the bot fills them in."""

"""topup invoice screen

Revision ID: e7a3c91d4b58
Revises: c5d2f8a61b37
Create Date: 2026-10-25 18:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e7a3c91d4b58'
down_revision: Union[str, Sequence[str], None] = 'c5d2f8a61b37'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

KEY = 'topup_invoice'
TEXT = 'После оплаты нажмите «Проверить оплату» — баланс пополнится автоматически.'


def upgrade() -> None:
    """Add the invoice screen for databases that were seeded before it existed."""
    bind = op.get_bind()
    found = bind.execute(sa.text('SELECT 1 FROM screens WHERE "key" = :k'), {'k': KEY}).first()
    if found:
        return
    bind.execute(
        sa.text(
            'INSERT INTO screens ("key", title, text, entities) '
            'VALUES (:k, :title, :text, :entities)'
        ),
        {'k': KEY, 'title': 'Счёт на оплату', 'text': TEXT, 'entities': '[]'},
    )


def downgrade() -> None:
    """Remove the invoice screen; its buttons and versions go with it."""
    bind = op.get_bind()
    ids = 'SELECT id FROM screens WHERE "key" = :k'
    bind.execute(sa.text(f'DELETE FROM buttons WHERE screen_id IN ({ids})'), {'k': KEY})
    bind.execute(sa.text(f'DELETE FROM screen_versions WHERE screen_id IN ({ids})'), {'k': KEY})
    bind.execute(sa.text('DELETE FROM screens WHERE "key" = :k'), {'k': KEY})

"""notifications: a timer with seconds (how long it ticks every second) and premium emoji
in the promo lines

Revision ID: e4b7c1d9a362
Revises: d4e9a2b7c613
Create Date: 2026-11-03 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e4b7c1d9a362'
down_revision: Union[str, Sequence[str], None] = 'd4e9a2b7c613'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table('auto_notices', schema=None) as batch_op:
        batch_op.add_column(sa.Column('line_entities', sa.JSON(), server_default='{}', nullable=False))
        batch_op.add_column(sa.Column('fast_first', sa.Integer(), server_default='10', nullable=False))
        batch_op.add_column(sa.Column('fast_last', sa.Integer(), server_default='10', nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('auto_notices', schema=None) as batch_op:
        batch_op.drop_column('fast_last')
        batch_op.drop_column('fast_first')
        batch_op.drop_column('line_entities')

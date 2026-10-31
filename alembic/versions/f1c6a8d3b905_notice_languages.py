"""notifications: the promo lines in the customer's language

Revision ID: f1c6a8d3b905
Revises: e4b7c1d9a362
Create Date: 2026-10-31 23:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f1c6a8d3b905'
down_revision: Union[str, Sequence[str], None] = 'e4b7c1d9a362'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table('auto_notices', schema=None) as batch_op:
        batch_op.add_column(sa.Column('line_texts', sa.JSON(), server_default='{}', nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('auto_notices', schema=None) as batch_op:
        batch_op.drop_column('line_texts')

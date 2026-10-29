"""product file delivery

Revision ID: b7d3e9f1a2c4
Revises: e2c8f4a7b913
Create Date: 2026-10-29 21:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b7d3e9f1a2c4'
down_revision: Union[str, Sequence[str], None] = 'e2c8f4a7b913'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """A product delivered as a file: every buyer gets the same Telegram document."""
    with op.batch_alter_table('products', schema=None) as batch_op:
        batch_op.add_column(sa.Column('file_id', sa.String(length=256), nullable=True))
        batch_op.add_column(sa.Column('file_name', sa.String(length=128), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('products', schema=None) as batch_op:
        batch_op.drop_column('file_name')
        batch_op.drop_column('file_id')

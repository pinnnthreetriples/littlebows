"""copier tasks remember what they were charged

Revision ID: a8c3e5f1b724
Revises: c5a9e1d7f3b2
Create Date: 2026-10-30 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a8c3e5f1b724'
down_revision: Union[str, Sequence[str], None] = 'c5a9e1d7f3b2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Tasks started before this migration were free: they keep charged_cents = 0.
    with op.batch_alter_table('copier_tasks') as batch:
        batch.add_column(sa.Column('charged_cents', sa.Integer(), nullable=False, server_default='0'))
        batch.add_column(sa.Column('refunded_cents', sa.Integer(), nullable=False, server_default='0'))


def downgrade() -> None:
    with op.batch_alter_table('copier_tasks') as batch:
        batch.drop_column('refunded_cents')
        batch.drop_column('charged_cents')

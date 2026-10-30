"""copier progress: how many posts this task copies and how fast

total_count is the number of source posts the task will copy (exact with a limit, an estimate
otherwise), done_posts how many were handled so far (an album is one post) and pace_seconds the
smoothed seconds per post; the status screen shows the bar and the time left from them.

Revision ID: a6d3f8b2c4e1
Revises: a8c3e5f1b724
Create Date: 2026-10-30 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a6d3f8b2c4e1'
down_revision: Union[str, Sequence[str], None] = 'a8c3e5f1b724'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('copier_tasks') as batch:
        batch.add_column(sa.Column('total_count', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('done_posts', sa.Integer(), nullable=False, server_default='0'))
        batch.add_column(sa.Column('pace_seconds', sa.Float(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('copier_tasks') as batch:
        for name in ('pace_seconds', 'done_posts', 'total_count'):
            batch.drop_column(name)

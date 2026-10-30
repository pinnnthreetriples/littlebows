"""copier job state: params and resume point

Revision ID: d7e4a91b3c58
Revises: c1a2b3c4d5e6
Create Date: 2026-10-28 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd7e4a91b3c58'
down_revision: Union[str, Sequence[str], None] = 'c1a2b3c4d5e6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('copier_tasks') as batch:
        batch.add_column(sa.Column('preset', sa.String(length=32), nullable=False, server_default='safe'))
        batch.add_column(sa.Column('clear_mode', sa.String(length=16), nullable=False, server_default='none'))
        batch.add_column(sa.Column('filter_data', sa.JSON(), nullable=True))
        batch.add_column(sa.Column('writer_kind', sa.String(length=8), nullable=True))
        batch.add_column(sa.Column('last_source_id', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('delete_before_id', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('emoji_stripped', sa.Integer(), nullable=False, server_default='0'))
        batch.add_column(sa.Column('started_at', sa.DateTime(), nullable=True))
    # Tasks left over from before this migration have no saved params and cannot be resumed.
    op.execute(
        "UPDATE copier_tasks SET status = 'failed', error_message = 'Прервано обновлением', "
        "finished_at = CURRENT_TIMESTAMP WHERE status IN ('pending', 'running')"
    )


def downgrade() -> None:
    with op.batch_alter_table('copier_tasks') as batch:
        for name in ('started_at', 'emoji_stripped', 'delete_before_id', 'last_source_id',
                     'writer_kind', 'filter_data', 'clear_mode', 'preset'):
            batch.drop_column(name)

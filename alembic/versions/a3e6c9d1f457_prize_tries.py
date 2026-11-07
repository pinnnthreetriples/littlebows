"""a game prize can be a try

Revision ID: a3e6c9d1f457
Revises: f1b7c3d9a246
Create Date: 2026-11-07 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a3e6c9d1f457'
down_revision: Union[str, Sequence[str], None] = 'f1b7c3d9a246'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Columns only: every prize and play that exists keeps giving what it gave (0 tries).
    with op.batch_alter_table('game_prizes') as batch:
        batch.add_column(sa.Column('tries_count', sa.Integer(), nullable=False, server_default='0'))
    with op.batch_alter_table('game_plays') as batch:
        batch.add_column(sa.Column('tries_count', sa.Integer(), nullable=False, server_default='0'))


def downgrade() -> None:
    with op.batch_alter_table('game_plays') as batch:
        batch.drop_column('tries_count')
    with op.batch_alter_table('game_prizes') as batch:
        batch.drop_column('tries_count')

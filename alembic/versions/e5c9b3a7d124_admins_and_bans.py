"""admins added in the bot, and users the admin blocked

What this changes in the data (nothing is removed or rewritten):
- creates the table `admins`: the people the main admin (the first ID of ADMIN_IDS) added in
  «👮 Админы»; they have every right except managing admins;
- adds `users.banned` (off for everybody): a user an admin blocked cannot use the bot or the games.
  It is separate from `users.blocked`, which only says the user blocked the bot.

Revision ID: e5c9b3a7d124
Revises: d8f3a1c6e425
Create Date: 2026-11-07 20:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e5c9b3a7d124'
down_revision: Union[str, Sequence[str], None] = 'd8f3a1c6e425'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'admins',
        sa.Column('user_id', sa.BigInteger(), autoincrement=False, nullable=False),
        sa.Column('added_by', sa.BigInteger(), nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.PrimaryKeyConstraint('user_id'),
    )
    with op.batch_alter_table('users') as batch:
        batch.add_column(sa.Column('banned', sa.Boolean(), server_default='0', nullable=False))


def downgrade() -> None:
    with op.batch_alter_table('users') as batch:
        batch.drop_column('banned')
    op.drop_table('admins')

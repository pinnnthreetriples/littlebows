"""referral bonus on orders

The referrer is now paid a percent of the referee's purchases, not top-ups. Each order keeps
the bonus it paid, so a refund can take exactly that amount back.

Revision ID: b41e7c9a2d10
Revises: d5613284f59e
Create Date: 2026-10-25 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b41e7c9a2d10'
down_revision: Union[str, Sequence[str], None] = 'd5613284f59e'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table('orders', schema=None) as batch_op:
        batch_op.add_column(
            sa.Column('ref_bonus_cents', sa.Integer(), nullable=False, server_default='0')
        )


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('orders', schema=None) as batch_op:
        batch_op.drop_column('ref_bonus_cents')

"""automatic notifications: rules, one row per delivery, and personal promo codes

Revision ID: d9a4e6b2c517
Revises: a2c5e8f1b3d7
Create Date: 2026-11-02 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd9a4e6b2c517'
down_revision: Union[str, Sequence[str], None] = 'a2c5e8f1b3d7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('auto_notices',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('title', sa.String(length=64), nullable=False),
    sa.Column('enabled', sa.Boolean(), nullable=False),
    sa.Column('screen_key', sa.String(length=64), nullable=False),
    sa.Column('delay_minutes', sa.Integer(), nullable=False),
    sa.Column('audience', sa.String(length=8), nullable=False),
    sa.Column('since', sa.DateTime(), nullable=True),
    sa.Column('stop_on', sa.JSON(), nullable=False),
    sa.Column('promo_kind', sa.String(length=8), nullable=False),
    sa.Column('promo_value', sa.Integer(), nullable=False),
    sa.Column('promo_hours', sa.Integer(), nullable=False),
    sa.Column('promo_prefix', sa.String(length=16), nullable=False),
    sa.Column('timer', sa.Boolean(), nullable=False),
    sa.Column('code_line', sa.Text(), nullable=False),
    sa.Column('timer_line', sa.Text(), nullable=False),
    sa.Column('expired_line', sa.Text(), nullable=False),
    sa.Column('used_line', sa.Text(), nullable=False),
    sa.Column('sort', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('screen_key')
    )
    op.create_table('notice_sends',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('notice_id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.BigInteger(), nullable=False),
    sa.Column('status', sa.String(length=8), nullable=False),
    sa.Column('message_id', sa.Integer(), nullable=True),
    sa.Column('promo_id', sa.Integer(), nullable=True),
    sa.Column('expires_at', sa.DateTime(), nullable=True),
    sa.Column('shown', sa.String(length=32), nullable=False),
    sa.Column('sent_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('touched_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.ForeignKeyConstraint(['notice_id'], ['auto_notices.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['promo_id'], ['promo_codes.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('notice_id', 'user_id')
    )
    with op.batch_alter_table('notice_sends', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_notice_sends_user_id'), ['user_id'], unique=False)

    with op.batch_alter_table('promo_codes', schema=None) as batch_op:
        batch_op.add_column(sa.Column('owner_id', sa.BigInteger(), nullable=True))



def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('promo_codes', schema=None) as batch_op:
        batch_op.drop_column('owner_id')

    with op.batch_alter_table('notice_sends', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_notice_sends_user_id'))

    op.drop_table('notice_sends')
    op.drop_table('auto_notices')

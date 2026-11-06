"""DELETES DATA: drops the balance, the top-ups and the balance journal

The previous change made every purchase a direct payment; nothing reads or writes the balance
any more. This one removes for good:
- the tables `topups` (the retired balance top-ups) and `balance_ops` (the balance journal) with
  every row in them;
- `users.balance_cents` and `users.debt_cents`: whatever was left on anybody's balance;
- `stars_payments.topup_id`: which top-up a stars payment once credited (the payments themselves,
  and which invoice they paid, stay).

Downgrade brings back the empty tables and the columns, not the data.

Revision ID: a9d3e7b1c405
Revises: f4c1a8d6b207
Create Date: 2026-11-07 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a9d3e7b1c405'
down_revision: Union[str, Sequence[str], None] = 'f4c1a8d6b207'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_table('balance_ops')
    with op.batch_alter_table('stars_payments') as batch:
        batch.drop_column('topup_id')
    op.drop_table('topups')
    with op.batch_alter_table('users') as batch:
        batch.drop_column('balance_cents')
        batch.drop_column('debt_cents')


def _create_tables() -> None:
    op.create_table(
        'topups',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.BigInteger(), nullable=False),
        sa.Column('method', sa.String(length=16), nullable=False),
        sa.Column('external_id', sa.String(length=128), nullable=True),
        sa.Column('amount_cents', sa.Integer(), nullable=False),
        sa.Column('pay_url', sa.String(length=512), nullable=True),
        sa.Column('status', sa.String(length=16), nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.Column('expires_at', sa.DateTime(), nullable=True),
        sa.Column('stars', sa.Integer(), nullable=True),
        sa.Column('stars_charge_id', sa.String(length=128), nullable=True),
        sa.Column('videos', sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('external_id'),
        sa.UniqueConstraint('stars_charge_id'),
    )
    op.create_index('ix_topups_stars_charge_id', 'topups', ['stars_charge_id'])
    op.create_table(
        'balance_ops',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.BigInteger(), nullable=False),
        sa.Column('delta_cents', sa.Integer(), nullable=False),
        sa.Column('balance_after_cents', sa.Integer(), nullable=False),
        sa.Column('kind', sa.String(length=16), nullable=False),
        sa.Column('topup_id', sa.Integer(), nullable=True),
        sa.Column('order_id', sa.Integer(), nullable=True),
        sa.Column('admin_id', sa.BigInteger(), nullable=True),
        sa.Column('note', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['topup_id'], ['topups.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['order_id'], ['orders.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_balance_ops_user_id_id', 'balance_ops', ['user_id', 'id'])


def downgrade() -> None:
    """The tables and the columns come back empty: the data is gone with this migration."""
    with op.batch_alter_table('users') as batch:
        batch.add_column(sa.Column('balance_cents', sa.Integer(), nullable=False, server_default='0'))
        batch.add_column(sa.Column('debt_cents', sa.Integer(), nullable=False, server_default='0'))
    _create_tables()
    with op.batch_alter_table('stars_payments') as batch:
        batch.add_column(sa.Column('topup_id', sa.Integer(), nullable=True))
        batch.create_foreign_key(
            'fk_stars_payments_topup_id_topups', 'topups', ['topup_id'], ['id'], ondelete='SET NULL'
        )

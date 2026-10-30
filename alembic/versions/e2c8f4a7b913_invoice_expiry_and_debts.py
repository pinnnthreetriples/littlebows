"""invoice expiry and debts

topups.expires_at: each invoice keeps the lifetime it was issued with. Existing rows get
created_at + the current invoice lifetime (the best we know), so old pending stars invoices,
which never expired before, are expired by the background job on its next tick.

users.debt_cents: what a take-back (a refunded order's referral bonus, a refunded stars payment)
could not get from the balance; later credits pay it off first.

Any balance SQLite had turned into a REAL by an integer overflow is cast back to INTEGER.

Revision ID: e2c8f4a7b913
Revises: d7e4a91b3c58
Create Date: 2026-10-29 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e2c8f4a7b913'
down_revision: Union[str, Sequence[str], None] = 'd7e4a91b3c58'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEFAULT_MINUTES = 60


def _invoice_minutes(conn: sa.Connection) -> int:
    raw = conn.execute(
        sa.text("SELECT value FROM settings WHERE key = 'invoice_minutes'")
    ).scalar()
    return int(raw) if raw and str(raw).isdigit() and int(raw) > 0 else DEFAULT_MINUTES


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table('topups', schema=None) as batch_op:
        batch_op.add_column(sa.Column('expires_at', sa.DateTime(), nullable=True))
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.add_column(
            sa.Column('debt_cents', sa.Integer(), nullable=False, server_default='0')
        )
    conn = op.get_bind()
    minutes = _invoice_minutes(conn)
    conn.execute(
        sa.text(
            "UPDATE topups SET expires_at = datetime(created_at, :shift) WHERE expires_at IS NULL"
        ),
        {"shift": f"+{minutes} minutes"},
    )
    conn.execute(
        sa.text(
            "UPDATE users SET balance_cents = CAST(balance_cents AS INTEGER) "
            "WHERE typeof(balance_cents) = 'real'"
        )
    )


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_column('debt_cents')
    with op.batch_alter_table('topups', schema=None) as batch_op:
        batch_op.drop_column('expires_at')

"""telegram stars topups

Top-ups remember the star price of a Stars invoice and Telegram's charge id (for refunds).
An existing «Пополнение баланса» screen gets the «⭐ Звёзды» button under CryptoBot;
a fresh database gets it from the seed.

Revision ID: d5613284f59e
Revises: 0cffcff0e1a9
Create Date: 2026-10-25 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd5613284f59e'
down_revision: Union[str, Sequence[str], None] = '0cffcff0e1a9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ACTION = "sys:topup_stars"


def _add_button() -> None:
    conn = op.get_bind()
    screen_id = conn.execute(sa.text("SELECT id FROM screens WHERE key = 'topup'")).scalar()
    if screen_id is None:
        return
    rows = sa.text('SELECT MAX("row") FROM buttons WHERE screen_id = :s AND action = :a')
    if conn.execute(rows, {"s": screen_id, "a": ACTION}).scalar() is not None:
        return
    after = conn.execute(rows, {"s": screen_id, "a": "sys:topup_cryptobot"}).scalar()
    last = conn.execute(
        sa.text('SELECT MAX("row") FROM buttons WHERE screen_id = :s'), {"s": screen_id}
    ).scalar()
    # Under CryptoBot; without it, above the last row (the «Назад» button).
    row = after + 1 if after is not None else (last or 0)
    conn.execute(
        sa.text('UPDATE buttons SET "row" = "row" + 1 WHERE screen_id = :s AND "row" >= :r'),
        {"s": screen_id, "r": row},
    )
    conn.execute(
        sa.text(
            'INSERT INTO buttons (screen_id, "row", pos, text, action, visible) '
            "VALUES (:s, :r, 0, :t, :a, 1)"
        ),
        {"s": screen_id, "r": row, "t": "⭐ Звёзды", "a": ACTION},
    )


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table('topups', schema=None) as batch_op:
        batch_op.add_column(sa.Column('stars', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('stars_charge_id', sa.String(length=128), nullable=True))
    _add_button()


def downgrade() -> None:
    """Downgrade schema."""
    op.execute(f"DELETE FROM buttons WHERE action = '{ACTION}'")
    with op.batch_alter_table('topups', schema=None) as batch_op:
        batch_op.drop_column('stars_charge_id')
        batch_op.drop_column('stars')

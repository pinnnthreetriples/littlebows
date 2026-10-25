"""remove the OrbChain top-up button

The OrbChain payment method is gone. Existing databases still show its «Крипто» button on
the «Пополнение баланса» screen; it is removed here by action, not by id. Old top-up rows with
method "crypto" and the unused «crypto_enabled» setting are history and stay untouched.

Revision ID: a4f19c7e2b60
Revises: e7a3c91d4b58
Create Date: 2026-10-25 21:00:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "a4f19c7e2b60"
down_revision: Union[str, Sequence[str], None] = "e7a3c91d4b58"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ACTION = "sys:topup_crypto"
TEXT = "💎 Криптовалюта"


def upgrade() -> None:
    """Delete the button on every screen; close the row it leaves empty."""
    bind = op.get_bind()
    found = bind.execute(
        sa.text('SELECT screen_id, "row" FROM buttons WHERE action = :a'), {"a": ACTION}
    ).all()
    bind.execute(sa.text("DELETE FROM buttons WHERE action = :a"), {"a": ACTION})
    for screen_id, row in found:
        left = bind.execute(
            sa.text('SELECT 1 FROM buttons WHERE screen_id = :s AND "row" = :r'),
            {"s": screen_id, "r": row},
        ).first()
        if left is None:
            bind.execute(
                sa.text('UPDATE buttons SET "row" = "row" - 1 WHERE screen_id = :s AND "row" > :r'),
                {"s": screen_id, "r": row},
            )


def downgrade() -> None:
    """Put the button back as the first row of the «topup» screen (where the seed had it).

    The action has no handler any more, so it only restores the layout; the original text and
    colour of an edited button are not remembered."""
    bind = op.get_bind()
    screen_id = bind.execute(sa.text("SELECT id FROM screens WHERE key = 'topup'")).scalar()
    if screen_id is None:
        return
    exists = bind.execute(
        sa.text("SELECT 1 FROM buttons WHERE screen_id = :s AND action = :a"),
        {"s": screen_id, "a": ACTION},
    ).first()
    if exists:
        return
    bind.execute(
        sa.text('UPDATE buttons SET "row" = "row" + 1 WHERE screen_id = :s'), {"s": screen_id}
    )
    bind.execute(
        sa.text(
            'INSERT INTO buttons (screen_id, "row", pos, text, style, action, visible) '
            "VALUES (:s, 0, 0, :t, 'primary', :a, 1)"
        ),
        {"s": screen_id, "t": TEXT, "a": ACTION},
    )

"""balance movements ledger

Every change of users.balance_cents is now journalled in balance_ops (written in the same
transaction by UserRepo.add_balance). A user who already has money gets one «other» op
«Начальный остаток» so that sum(delta_cents) equals the balance from the start.
The «История баланса» screen and its profile button are added to databases seeded before them;
a fresh database gets both from the seed.

Revision ID: f3b8d27a5c19
Revises: a4f19c7e2b60
Create Date: 2026-10-25 22:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f3b8d27a5c19'
down_revision: Union[str, Sequence[str], None] = 'a4f19c7e2b60'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

KEY = 'balance_history'
ACTION = 'sys:balance_history'
SCREEN_TEXT = 'Ваши движения по балансу, новые сверху.'
BUTTON_TEXT = '🧾 История баланса'
OPENING = 'Начальный остаток'


def _add_screen(bind: sa.Connection) -> None:
    if bind.execute(sa.text('SELECT 1 FROM screens WHERE "key" = :k'), {'k': KEY}).first():
        return
    bind.execute(
        sa.text(
            'INSERT INTO screens ("key", title, text, entities) '
            'VALUES (:k, :title, :text, :entities)'
        ),
        {'k': KEY, 'title': 'История баланса', 'text': SCREEN_TEXT, 'entities': '[]'},
    )
    screen_id = bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {'k': KEY}).scalar()
    rows = [(0, 'Листание', 'slot:balance_pages'), (1, '⬅️ Назад', 'sys:profile')]
    for row, text, action in rows:
        bind.execute(
            sa.text(
                'INSERT INTO buttons (screen_id, "row", pos, text, action, visible) '
                'VALUES (:s, :r, 0, :t, :a, 1)'
            ),
            {'s': screen_id, 'r': row, 't': text, 'a': action},
        )


def _add_profile_button(bind: sa.Connection) -> None:
    screen_id = bind.execute(sa.text("SELECT id FROM screens WHERE \"key\" = 'profile'")).scalar()
    if screen_id is None:
        return
    max_row = sa.text('SELECT MAX("row") FROM buttons WHERE screen_id = :s AND action = :a')
    if bind.execute(max_row, {'s': screen_id, 'a': ACTION}).scalar() is not None:
        return
    after = bind.execute(max_row, {'s': screen_id, 'a': 'sys:orders'}).scalar()
    last = bind.execute(
        sa.text('SELECT MAX("row") FROM buttons WHERE screen_id = :s'), {'s': screen_id}
    ).scalar()
    # Under «История заказов»; without it, above the last row (the «Назад» button).
    row = after + 1 if after is not None else (last or 0)
    bind.execute(
        sa.text('UPDATE buttons SET "row" = "row" + 1 WHERE screen_id = :s AND "row" >= :r'),
        {'s': screen_id, 'r': row},
    )
    bind.execute(
        sa.text(
            'INSERT INTO buttons (screen_id, "row", pos, text, action, visible) '
            'VALUES (:s, :r, 0, :t, :a, 1)'
        ),
        {'s': screen_id, 'r': row, 't': BUTTON_TEXT, 'a': ACTION},
    )


def upgrade() -> None:
    """Create the journal, open it for users who already have money, add the screen."""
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
        sa.ForeignKeyConstraint(['order_id'], ['orders.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['topup_id'], ['topups.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    with op.batch_alter_table('balance_ops', schema=None) as batch_op:
        batch_op.create_index('ix_balance_ops_user_id_id', ['user_id', 'id'], unique=False)
    bind = op.get_bind()
    bind.execute(
        sa.text(
            'INSERT INTO balance_ops (user_id, delta_cents, balance_after_cents, kind, note) '
            "SELECT id, balance_cents, balance_cents, 'other', :note "
            'FROM users WHERE balance_cents != 0 ORDER BY id'
        ),
        {'note': OPENING},
    )
    _add_screen(bind)
    _add_profile_button(bind)


def downgrade() -> None:
    """Remove the screen and its button, then the journal (the balances stay as they are)."""
    bind = op.get_bind()
    found = bind.execute(
        sa.text('SELECT screen_id, "row" FROM buttons WHERE action = :a'), {'a': ACTION}
    ).all()
    bind.execute(sa.text('DELETE FROM buttons WHERE action = :a'), {'a': ACTION})
    for screen_id, row in found:
        left = bind.execute(
            sa.text('SELECT 1 FROM buttons WHERE screen_id = :s AND "row" = :r'),
            {'s': screen_id, 'r': row},
        ).first()
        if left is None:
            bind.execute(
                sa.text('UPDATE buttons SET "row" = "row" - 1 WHERE screen_id = :s AND "row" > :r'),
                {'s': screen_id, 'r': row},
            )
    ids = 'SELECT id FROM screens WHERE "key" = :k'
    bind.execute(sa.text(f'DELETE FROM buttons WHERE screen_id IN ({ids})'), {'k': KEY})
    bind.execute(sa.text(f'DELETE FROM screen_versions WHERE screen_id IN ({ids})'), {'k': KEY})
    bind.execute(sa.text('DELETE FROM screens WHERE "key" = :k'), {'k': KEY})
    with op.batch_alter_table('balance_ops', schema=None) as batch_op:
        batch_op.drop_index('ix_balance_ops_user_id_id')
    op.drop_table('balance_ops')

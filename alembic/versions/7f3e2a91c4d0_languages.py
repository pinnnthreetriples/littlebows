"""languages: translations of screens and buttons, the user's language

Revision ID: 7f3e2a91c4d0
Revises: d4a8c6e2f913
Create Date: 2026-10-30 21:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '7f3e2a91c4d0'
down_revision: Union[str, Sequence[str], None] = 'd4a8c6e2f913'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ACTION = 'sys:language'


def upgrade() -> None:
    """Add the translation columns and the «🌐 Язык» button to the profile, above «Назад»."""
    with op.batch_alter_table('screens') as batch:
        batch.add_column(sa.Column('texts', sa.JSON(), server_default='{}', nullable=False))
    with op.batch_alter_table('buttons') as batch:
        batch.add_column(sa.Column('texts', sa.JSON(), server_default='{}', nullable=False))
    with op.batch_alter_table('screen_versions') as batch:
        batch.add_column(sa.Column('lang', sa.String(length=8), server_default='ru', nullable=False))
    with op.batch_alter_table('users') as batch:
        batch.add_column(sa.Column('lang', sa.String(length=8), nullable=True))
    _add_profile_button(op.get_bind())


def _add_profile_button(bind) -> None:
    screen = bind.execute(sa.text('SELECT id FROM screens WHERE "key" = \'profile\'')).first()
    if screen is None:  # a fresh database: the seed builds the profile with the button
        return
    sid = screen[0]
    if bind.execute(
        sa.text('SELECT 1 FROM buttons WHERE screen_id = :s AND action = :a'), {'s': sid, 'a': ACTION}
    ).first():
        return
    back = bind.execute(
        sa.text("SELECT MIN(row) FROM buttons WHERE screen_id = :s AND action = 'screen:main'"),
        {'s': sid},
    ).scalar()
    if back is None:
        last = bind.execute(
            sa.text('SELECT MAX(row) FROM buttons WHERE screen_id = :s'), {'s': sid}
        ).scalar()
        row = 0 if last is None else last + 1
    else:
        row = back
        bind.execute(
            sa.text('UPDATE buttons SET row = row + 1 WHERE screen_id = :s AND row >= :r'),
            {'s': sid, 'r': row},
        )
    bind.execute(
        sa.text(
            'INSERT INTO buttons (screen_id, row, pos, text, action, visible, texts) '
            "VALUES (:s, :r, 0, '🌐 Язык', :a, 1, '{}')"
        ),
        {'s': sid, 'r': row, 'a': ACTION},
    )


def downgrade() -> None:
    """Drop the button (closing its row) and the columns; translations are lost."""
    bind = op.get_bind()
    placed = bind.execute(
        sa.text('SELECT screen_id, row FROM buttons WHERE action = :a'), {'a': ACTION}
    ).fetchall()
    bind.execute(sa.text('DELETE FROM buttons WHERE action = :a'), {'a': ACTION})
    for screen_id, row in placed:
        bind.execute(
            sa.text('UPDATE buttons SET row = row - 1 WHERE screen_id = :s AND row > :r'),
            {'s': screen_id, 'r': row},
        )
    with op.batch_alter_table('users') as batch:
        batch.drop_column('lang')
    with op.batch_alter_table('screen_versions') as batch:
        batch.drop_column('lang')
    with op.batch_alter_table('buttons') as batch:
        batch.drop_column('texts')
    with op.batch_alter_table('screens') as batch:
        batch.drop_column('texts')

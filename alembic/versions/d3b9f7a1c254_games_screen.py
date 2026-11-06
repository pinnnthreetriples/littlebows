"""games screen and its main-menu button

Revision ID: d3b9f7a1c254
Revises: c8f2a6d9e413
Create Date: 2026-11-06 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd3b9f7a1c254'
down_revision: Union[str, Sequence[str], None] = 'c8f2a6d9e413'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# As seeded (services/seed_data.py), frozen here. Buttons: (row, pos, text, action, style, icon).
KEY = 'games'
TITLE = 'Игры'
TEXT = ('🎰 Испытай удачу\n\nКолесо фортуны, кости и сапёр. Первая попытка в каждой игре — '
        'бесплатно, дальше выбирайте ставку: чем выше, тем ценнее призы.')
BUTTONS = [(0, 0, 'Играть', 'slot:play', None, None),
           (1, 0, '⬅️ Назад', 'screen:main', 'danger', '5249324237650414347')]
MAIN_BUTTON = (1, 0, '🎰 Испытать удачу', 'sys:games', None, None)


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {'k': key}).scalar()


def _insert(bind, screen_id: int, button) -> None:
    row, pos, text, action, style, icon = button
    bind.execute(
        sa.text(
            'INSERT INTO buttons (screen_id, row, pos, text, action, style, icon_emoji_id, visible) '
            'VALUES (:s, :row, :pos, :text, :action, :style, :icon, 1)'
        ),
        {'s': screen_id, 'row': row, 'pos': pos, 'text': text, 'action': action,
         'style': style, 'icon': icon},
    )


def upgrade() -> None:
    """The games screen and the main-menu button for a database seeded before them.
    A fresh database has no main screen yet: the seed adds both after the migrations."""
    bind = op.get_bind()
    main = _screen_id(bind, 'main')
    if main is None:
        return
    if _screen_id(bind, KEY) is None:
        bind.execute(
            sa.text('INSERT INTO screens ("key", title, text, entities) '
                    "VALUES (:k, :title, :text, '[]')"),
            {'k': KEY, 'title': TITLE, 'text': TEXT},
        )
        screen = _screen_id(bind, KEY)
        for button in BUTTONS:
            _insert(bind, screen, button)
    have = bind.execute(
        sa.text('SELECT 1 FROM buttons WHERE screen_id = :s AND action = :a'),
        {'s': main, 'a': MAIN_BUTTON[3]},
    ).first()
    if have is None:  # the new row goes under the catalog, the rest moves down
        bind.execute(
            sa.text('UPDATE buttons SET row = row + 1 WHERE screen_id = :s AND row >= :r'),
            {'s': main, 'r': MAIN_BUTTON[0]},
        )
        _insert(bind, main, MAIN_BUTTON)


def downgrade() -> None:
    """Remove the games screen and the main-menu button; the rows close up again."""
    bind = op.get_bind()
    main = _screen_id(bind, 'main')
    if main is not None:
        bind.execute(sa.text('DELETE FROM buttons WHERE screen_id = :s AND action = :a'),
                     {'s': main, 'a': MAIN_BUTTON[3]})
        left = bind.execute(
            sa.text('SELECT 1 FROM buttons WHERE screen_id = :s AND row = :r'),
            {'s': main, 'r': MAIN_BUTTON[0]},
        ).first()
        if left is None:
            bind.execute(
                sa.text('UPDATE buttons SET row = row - 1 WHERE screen_id = :s AND row > :r'),
                {'s': main, 'r': MAIN_BUTTON[0]},
            )
    ids = 'SELECT id FROM screens WHERE "key" = :k'
    bind.execute(sa.text(f'DELETE FROM buttons WHERE screen_id IN ({ids})'), {'k': KEY})
    bind.execute(sa.text(f'DELETE FROM screen_versions WHERE screen_id IN ({ids})'), {'k': KEY})
    bind.execute(sa.text('DELETE FROM screens WHERE "key" = :k'), {'k': KEY})

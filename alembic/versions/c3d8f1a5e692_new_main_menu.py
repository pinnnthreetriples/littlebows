"""new main menu: the reply keyboard, the archive; profile, orders and help go

The main menu is now a keyboard under the chat with six keys, and its buttons are the rows of the
«main» screen. For a database seeded before, this migration:
- replaces the buttons of «main» with the six new ones (any button the owner added or changed on
  that screen is replaced too) and rewords its text when it is still the factory's;
- removes the screens «profile», «orders», «order», «help» and «my_videos» with their buttons, and
  every button of another screen that opened one of them; «🎬 Мои видео» under a bought video
  becomes «📂МОЙ АРХИВ📂»;
- removes the owner's look settings of the order list.
The new screens (archive, support, full access, «видео скоро будет») are added by the seed at start-up.

Revision ID: c3d8f1a5e692
Revises: b6e2c9a4d718
Create Date: 2026-11-07 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c3d8f1a5e692'
down_revision: Union[str, Sequence[str], None] = 'b6e2c9a4d718'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# As seeded (services/seed_data.py), frozen here. Buttons: (row, pos, text, action, style).
MAIN = (
    (0, 0, '🎬 Купить видео', 'sys:videos', 'success'),
    (0, 1, '💎 Полный доступ', 'sys:full_access', 'primary'),
    (1, 0, '📂МОЙ АРХИВ📂', 'sys:archive', None),
    (1, 1, '🍀 Зона удачи', 'sys:games', 'success'),
    (2, 0, '💬 Поддержка', 'sys:support', None),
    (2, 1, '🌐 EN / RU', 'sys:language', None),
)
OLD_MAIN_TEXT = 'Добро пожаловать в магазин! Измените этот текст в режиме правки.'
NEW_MAIN_TEXT = 'Добро пожаловать! Выберите раздел в меню внизу.'
GONE = ('profile', 'orders', 'order', 'help', 'my_videos')
ACTIONS = (
    'sys:profile', 'sys:orders', 'sys:my_videos', 'slot:orders', 'slot:video_pages',
    *(f'screen:{key}' for key in GONE),
)
ORDER_LOOKS = ('look_style:orders', 'look_icon:orders', 'look_text:orders')


def _marks(prefix: str, values) -> tuple[str, dict]:
    return (
        ', '.join(f':{prefix}{i}' for i in range(len(values))),
        {f'{prefix}{i}': value for i, value in enumerate(values)},
    )


def _main(bind) -> None:
    screen_id = bind.execute(sa.text('SELECT id FROM screens WHERE "key" = \'main\'')).scalar()
    if screen_id is None:  # a fresh database: the seed makes the screen
        return
    bind.execute(sa.text('DELETE FROM buttons WHERE screen_id = :s'), {'s': screen_id})
    for row, pos, text, action, style in MAIN:
        bind.execute(
            sa.text(
                'INSERT INTO buttons (screen_id, row, pos, text, action, style, visible) '
                'VALUES (:s, :row, :pos, :text, :action, :style, 1)'
            ),
            {'s': screen_id, 'row': row, 'pos': pos, 'text': text, 'action': action, 'style': style},
        )
    bind.execute(
        sa.text(
            "UPDATE screens SET text = :new, texts = '{}' WHERE id = :s AND text = :old"
        ),
        {'new': NEW_MAIN_TEXT, 'old': OLD_MAIN_TEXT, 's': screen_id},
    )


def _gone(bind) -> None:
    marks, keys = _marks('k', GONE)
    ids = f'SELECT id FROM screens WHERE "key" IN ({marks})'
    for table in ('buttons', 'screen_versions'):
        bind.execute(sa.text(f'DELETE FROM {table} WHERE screen_id IN ({ids})'), keys)
    bind.execute(sa.text(f'DELETE FROM screens WHERE "key" IN ({marks})'), keys)
    # The «Мои видео» button under a bought video leads to the archive now.
    bind.execute(
        sa.text(
            "UPDATE buttons SET text = '📂МОЙ АРХИВ📂', action = 'sys:archive', texts = '{}' "
            "WHERE action = 'sys:my_videos' AND text = '🎬 Мои видео'"
        )
    )
    marks, actions = _marks('a', ACTIONS)
    bind.execute(sa.text(f'DELETE FROM buttons WHERE action IN ({marks})'), actions)


def _compact_rows(bind) -> None:
    """The rows of a screen that lost buttons are numbered 0, 1, 2... again."""
    rows = bind.execute(
        sa.text('SELECT DISTINCT screen_id, row FROM buttons ORDER BY screen_id, row')
    ).all()
    place: dict[int, int] = {}
    for screen_id, row in rows:
        new = place.get(screen_id, 0)
        place[screen_id] = new + 1
        if new != row:
            bind.execute(
                sa.text('UPDATE buttons SET row = :new WHERE screen_id = :s AND row = :old'),
                {'new': new, 's': screen_id, 'old': row},
            )


def _settings(bind) -> None:
    marks, keys = _marks('k', ORDER_LOOKS)
    bind.execute(sa.text(f'DELETE FROM settings WHERE "key" IN ({marks})'), keys)


def upgrade() -> None:
    bind = op.get_bind()
    _main(bind)
    _gone(bind)
    _compact_rows(bind)
    _settings(bind)


def downgrade() -> None:
    """The removed screens and the old menu are not brought back."""

"""«🎬 Купить видео»: the archive of links, who got which, the stars invoice's count, the screens

Revision ID: a7c4e9b2d813
Revises: d3b9f7a1c254
Create Date: 2026-11-06 20:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a7c4e9b2d813'
down_revision: Union[str, Sequence[str], None] = 'd3b9f7a1c254'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# As seeded (services/seed_data.py), frozen here. Buttons: (row, pos, text, action, style, icon).
BACK = '5249324237650414347'
BACK_VIDEOS = ('⬅️ Назад', 'sys:videos', 'danger', BACK)
SCREENS = {
    'videos': ('Купить видео',
               '🎬 Купить видео\n\nВ нашем архиве 5000+ уникальных видео.\n\nВыберите количество:',
               [(0, 0, 'Количество', 'slot:video_options', None, None),
                (1, 0, '✍️ Своё количество', 'sys:video_custom', 'success', None),
                (2, 0, '⬅️ Назад', 'screen:main', 'danger', BACK)]),
    'video_count': ('Видео: своё количество', '✍️ Отправьте количество видео сообщением.',
                    [(0, 0, *BACK_VIDEOS)]),
    'video_confirm': ('Видео: оплата', 'После оплаты выдача начнется автоматически.',
                      [(0, 0, '⭐ Оплатить звёздами', 'sys:video_stars', 'success', None),
                       (1, 0, '💰 Оплатить с баланса', 'sys:video_balance', None, None),
                       (2, 0, *BACK_VIDEOS)]),
    'video_invoice': ('Видео: счёт',
                      'Нажмите «Оплатить» — после оплаты видео придут сюда автоматически.',
                      [(0, 0, '⭐ Оплатить', 'sys:pay_go', 'success', None), (1, 0, *BACK_VIDEOS)]),
    'video_bought': ('Видео: выданы', '✅ Спасибо за покупку!',
                     [(0, 0, '🎬 Мои видео', 'sys:my_videos', None, None),
                      (1, 0, '🏠 В главное меню', 'screen:main', None, None)]),
    'my_videos': ('Мои видео', '🎬 Ваши видео, новые сверху:',
                  [(0, 0, 'Листание', 'slot:video_pages', None, None),
                   (1, 0, '⬅️ Назад', 'sys:profile', 'danger', BACK)]),
}
# A new row in an existing screen: (screen, the action whose row it goes under, button). The
# button's row is found at upgrade time; without that action it becomes the last row.
MENU_BUTTONS = (('main', 'screen:help', ('🎬 Купить видео', 'sys:videos', None, None)),
                ('profile', 'sys:balance_history', ('🎬 Мои видео', 'sys:my_videos', None, None)))


def _tables() -> None:
    op.create_table(
        'video_links',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('url', sa.String(length=512), nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('url'),
    )
    op.create_table(
        'video_issues',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.BigInteger(), nullable=False),
        sa.Column('link_id', sa.Integer(), nullable=False),
        sa.Column('order_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['link_id'], ['video_links.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['order_id'], ['orders.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_video_issues_user_id_link_id', 'video_issues', ['user_id', 'link_id'])
    with op.batch_alter_table('topups') as batch:
        batch.add_column(sa.Column('videos', sa.Integer(), nullable=True))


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


def _row_of(bind, screen_id: int, action: str):
    return bind.execute(
        sa.text('SELECT MIN(row) FROM buttons WHERE screen_id = :s AND action = :a'),
        {'s': screen_id, 'a': action},
    ).scalar()


def _add_row(bind, screen_id: int, under: str, button) -> None:
    if _row_of(bind, screen_id, button[1]) is not None:
        return
    above = _row_of(bind, screen_id, under)
    if above is None:
        above = bind.execute(
            sa.text('SELECT COALESCE(MAX(row), -1) FROM buttons WHERE screen_id = :s'),
            {'s': screen_id},
        ).scalar()
    bind.execute(
        sa.text('UPDATE buttons SET row = row + 1 WHERE screen_id = :s AND row > :r'),
        {'s': screen_id, 'r': above},
    )
    _insert(bind, screen_id, (above + 1, 0, *button))


def upgrade() -> None:
    """The tables, then the screens and menu rows for a database seeded before them.
    A fresh database has no screens yet: the seed adds them after the migrations."""
    _tables()
    bind = op.get_bind()
    if _screen_id(bind, 'main') is None:
        return
    for key, (title, text, buttons) in SCREENS.items():
        if _screen_id(bind, key) is not None:
            continue
        bind.execute(
            sa.text('INSERT INTO screens ("key", title, text, entities) '
                    "VALUES (:k, :title, :text, '[]')"),
            {'k': key, 'title': title, 'text': text},
        )
        screen = _screen_id(bind, key)
        for button in buttons:
            _insert(bind, screen, button)
    for key, under, button in MENU_BUTTONS:
        screen = _screen_id(bind, key)
        if screen is not None:
            _add_row(bind, screen, under, button)


def _remove_row(bind, screen_id: int, action: str) -> None:
    row = _row_of(bind, screen_id, action)
    if row is None:
        return
    bind.execute(sa.text('DELETE FROM buttons WHERE screen_id = :s AND action = :a'),
                 {'s': screen_id, 'a': action})
    left = bind.execute(
        sa.text('SELECT 1 FROM buttons WHERE screen_id = :s AND row = :r'),
        {'s': screen_id, 'r': row},
    ).first()
    if left is None:
        bind.execute(
            sa.text('UPDATE buttons SET row = row - 1 WHERE screen_id = :s AND row > :r'),
            {'s': screen_id, 'r': row},
        )


def downgrade() -> None:
    bind = op.get_bind()
    for key, _under, button in MENU_BUTTONS:
        screen = _screen_id(bind, key)
        if screen is not None:
            _remove_row(bind, screen, button[1])
    ids = 'SELECT id FROM screens WHERE "key" = :k'
    for key in SCREENS:
        bind.execute(sa.text(f'DELETE FROM buttons WHERE screen_id IN ({ids})'), {'k': key})
        bind.execute(sa.text(f'DELETE FROM screen_versions WHERE screen_id IN ({ids})'), {'k': key})
        bind.execute(sa.text('DELETE FROM screens WHERE "key" = :k'), {'k': key})
    with op.batch_alter_table('topups') as batch:
        batch.drop_column('videos')
    op.drop_index('ix_video_issues_user_id_link_id', table_name='video_issues')
    op.drop_table('video_issues')
    op.drop_table('video_links')

"""copier screens become editable

Revision ID: b9e4c2a7d153
Revises: a6d3f8b2c4e1
Create Date: 2026-10-30 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b9e4c2a7d153'
down_revision: Union[str, Sequence[str], None] = 'a6d3f8b2c4e1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# The copier's screens as seeded (services/seed_copier.py), frozen here: text, entities as JSON,
# buttons as (row, pos, text, action, style, icon_emoji_id).
SCREENS = [{'key': 'copier_source',
  'title': 'Копирование: шаг 1 — источник',
  'text': '📥 Шаг 1 из 2: Канал-источник (ОТКУДА копировать)\n'
          '\n'
          'Отправьте ссылку или @username канала, откуда нужно скопировать посты.\n'
          '(Либо просто перешлите любой пост из канала-источника сюда)\n'
          '\n'
          'ℹ️ Посты переносятся в хронологическом порядке (от старых к новым).\n'
          '\n'
          'Примеры:\n'
          '• @channel_source\n'
          '• https://t.me/channel_source\n'
          '\n'
          '(Ваш собственный канал, куда нужно скопировать, вы укажете на следующем шаге!)',
  'entities': '[{"type": "bold", "offset": 3, "length": 46}, {"type": "bold", "offset": 90, '
              '"length": 6}, {"type": "italic", "offset": 122, "length": 59}, {"type": '
              '"italic", "offset": 186, "length": 64}, {"type": "italic", "offset": 252, '
              '"length": 8}, {"type": "code", "offset": 263, "length": 15}, {"type": "code", '
              '"offset": 281, "length": 27}, {"type": "italic", "offset": 310, "length": 78}]',
  'buttons': [(0, 0, '❌ Отмена', 'sys:channel_copier', 'danger', '5249324237650414347')]},
 {'key': 'copier_target',
  'title': 'Копирование: шаг 2 — целевой канал',
  'text': '📤 Шаг 2 из 2: Ваш целевой канал (КУДА копировать)\n'
          '\n'
          'Отправьте ссылку, @username, ID или инвайт-ссылку канала, куда нужно скопировать '
          'посты.\n'
          '(Либо просто перешлите любой пост из вашего канала сюда)\n'
          '\n'
          'Примеры:\n'
          '• @my_channel\n'
          '• https://t.me/+6JILp7JrSwdjNzcy\n'
          '• -1001234567890\n'
          '\n'
          '⚠️ Важно: вы должны быть администратором этого канала. Добавьте в канал '
          'администраторами нашего бота и аккаунт-копировщик (его имя покажем ниже) с правами '
          '«Публикация сообщений» и «Удаление сообщений» — тогда сохранятся премиум-эмодзи.',
  'entities': '[{"type": "bold", "offset": 3, "length": 47}, {"type": "bold", "offset": 110, '
              '"length": 4}, {"type": "italic", "offset": 140, "length": 56}, {"type": '
              '"italic", "offset": 198, "length": 8}, {"type": "code", "offset": 209, '
              '"length": 11}, {"type": "code", "offset": 223, "length": 30}, {"type": "code", '
              '"offset": 256, "length": 14}, {"type": "bold", "offset": 275, "length": 6}]',
  'buttons': [(0, 0, '❌ Отмена', 'sys:channel_copier', 'danger', '5249324237650414347')]},
 {'key': 'copier_confirm',
  'title': 'Копирование: параметры и запуск',
  'text': '⚙️ Параметры копирования:',
  'entities': '[{"type": "bold", "offset": 3, "length": 22}]',
  'buttons': [(0, 0, 'Параметры копирования', 'slot:copier_options', None, None),
              (1, 0, '🚀 Запустить копирование', 'sys:copier_confirm_start', None, None),
              (1, 1, '🚀 Запустить за', 'sys:copier_confirm_paid', None, None),
              (2, 0, '❌ Отмена', 'sys:channel_copier', 'danger', '5249324237650414347')]},
 {'key': 'copier_filter',
  'title': 'Копирование: фильтр удаления',
  'text': '🎯 Настройка выборочного удаления\n'
          '\n'
          'Укажите даты, месяцы или номера постов для удаления:\n'
          '• Месяцы: сентябрь 2024, декабрь\n'
          '• Диапазоны дат: 01.09.2024 - 15.09.2024\n'
          '• Конкретные даты: 15.10.2024\n'
          '• Номера постов: посты 12, 15, 20-25\n'
          '\n'
          'Можно комбинировать несколько правил (каждое с новой строки или через запятую).',
  'entities': '[{"type": "bold", "offset": 3, "length": 30}, {"type": "bold", "offset": 90, '
              '"length": 7}, {"type": "code", "offset": 98, "length": 22}, {"type": "bold", '
              '"offset": 123, "length": 14}, {"type": "code", "offset": 138, "length": 23}, '
              '{"type": "bold", "offset": 164, "length": 16}, {"type": "code", "offset": 181, '
              '"length": 10}, {"type": "bold", "offset": 194, "length": 14}, {"type": "code", '
              '"offset": 209, "length": 19}, {"type": "italic", "offset": 230, "length": 79}]',
  'buttons': [(0,
               0,
               '⬅️ Назад к параметрам',
               'sys:copier_filter_cancel',
               'danger',
               '5249324237650414347')]},
 {'key': 'copier_filter_summary',
  'title': 'Копирование: план удаления',
  'text': 'Подтвердите выбор или измените правила:',
  'entities': '[]',
  'buttons': [(0, 0, '✅ Подтвердить фильтр', 'sys:copier_filter_confirm', None, None),
              (1, 0, '✏️ Изменить', 'sys:copier_filter_edit', None, None),
              (1, 1, '❌ Отмена', 'sys:copier_filter_cancel', 'danger', '5249324237650414347')]},
 {'key': 'copier_started',
  'title': 'Копирование: запущено',
  'text': '🚀 Копирование канала успешно запущено!',
  'entities': '[{"type": "bold", "offset": 3, "length": 36}]',
  'buttons': []},
 {'key': 'copier_queued',
  'title': 'Копирование: задача в очереди',
  'text': 'Копирование начнётся, когда освободится аккаунт-копировщик.',
  'entities': '[]',
  'buttons': []},
 {'key': 'copier_status',
  'title': 'Копирование: статус задачи',
  'text': '📋 Копирование канала в процессе',
  'entities': '[{"type": "bold", "offset": 3, "length": 29}]',
  'buttons': [(0, 0, '🔄 Обновить статус', 'sys:channel_copier', 'primary', None),
              (0, 1, '⏹ Остановить', 'sys:copier_stop', 'danger', None),
              (1, 0, '⬅️ Назад в Скрипты', 'screen:custom1', 'danger', '5249324237650414347')]},
 {'key': 'copier_short',
  'title': 'Копирование: недостаточно средств',
  'text': '💳 Недостаточно средств для запуска копирования.',
  'entities': '[]',
  'buttons': [(0, 0, '💳 Пополнить баланс', 'sys:topup', 'success', None),
              (1, 0, '❌ Отмена', 'sys:channel_copier', 'danger', '5249324237650414347')]}]


def upgrade() -> None:
    """Add the copier's screens to a database that was seeded before them; skip any that exists.
    A fresh database has no main screen yet: the seed adds every screen after the migrations."""
    bind = op.get_bind()
    if not bind.execute(sa.text('SELECT 1 FROM screens WHERE "key" = :k'), {'k': 'main'}).first():
        return
    for screen in SCREENS:
        found = bind.execute(
            sa.text('SELECT 1 FROM screens WHERE "key" = :k'), {'k': screen['key']}
        ).first()
        if found:
            continue
        bind.execute(
            sa.text(
                'INSERT INTO screens ("key", title, text, entities) '
                'VALUES (:k, :title, :text, :entities)'
            ),
            {
                'k': screen['key'],
                'title': screen['title'],
                'text': screen['text'],
                'entities': screen['entities'],
            },
        )
        screen_id = bind.execute(
            sa.text('SELECT id FROM screens WHERE "key" = :k'), {'k': screen['key']}
        ).scalar_one()
        for row, pos, text, action, style, icon in screen['buttons']:
            bind.execute(
                sa.text(
                    'INSERT INTO buttons (screen_id, row, pos, text, action, style, '
                    'icon_emoji_id, visible) VALUES (:s, :row, :pos, :text, :action, :style, '
                    ':icon, 1)'
                ),
                {
                    's': screen_id,
                    'row': row,
                    'pos': pos,
                    'text': text,
                    'action': action,
                    'style': style,
                    'icon': icon,
                },
            )


def downgrade() -> None:
    """Remove the copier's screens; their buttons and versions go with them."""
    bind = op.get_bind()
    ids = 'SELECT id FROM screens WHERE "key" = :k'
    for screen in SCREENS:
        k = {'k': screen['key']}
        bind.execute(sa.text(f'DELETE FROM buttons WHERE screen_id IN ({ids})'), k)
        bind.execute(sa.text(f'DELETE FROM screen_versions WHERE screen_id IN ({ids})'), k)
        bind.execute(sa.text('DELETE FROM screens WHERE "key" = :k'), k)

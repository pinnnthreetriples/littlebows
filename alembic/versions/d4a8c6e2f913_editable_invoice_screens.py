"""invoice, expired and open-invoice screens become editable

Revision ID: d4a8c6e2f913
Revises: b9e4c2a7d153
Create Date: 2026-10-30 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd4a8c6e2f913'
down_revision: Union[str, Sequence[str], None] = 'b9e4c2a7d153'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# As seeded (services/seed_data.py), frozen here. Buttons: (row, pos, text, action, style, icon).
INVOICE_KEY = 'topup_invoice'
INVOICE_BUTTONS = [(0, 0, '💳 Перейти к оплате', 'sys:pay_go', 'success', None),
 (1, 0, '🔄 Проверить оплату', 'sys:check_topup', None, None),
 (2, 0, '⬅️ Другой способ', 'sys:topup', 'danger', '5249324237650414347')]
SCREENS = [{'key': 'topup_expired',
  'title': 'Счёт: срок истёк',
  'text': 'Срок действия счёта истёк. Создайте новый — это займёт секунду.',
  'buttons': [(0, 0, '🔁 Создать новый счёт', 'sys:topup_again', 'success', None),
              (1, 0, '⬅️ Другой способ', 'sys:topup', 'danger', '5249324237650414347')]},
 {'key': 'topup_cancelled',
  'title': 'Счёт: отменён',
  'text': 'Этот счёт отменён. Создайте новый — это займёт секунду.',
  'buttons': [(0, 0, '🔁 Создать новый счёт', 'sys:topup_again', 'success', None),
              (1, 0, '⬅️ Другой способ', 'sys:topup', 'danger', '5249324237650414347')]},
 {'key': 'topup_limit',
  'title': 'Счёт: есть неоплаченные',
  'text': 'У вас есть неоплаченные счета:',
  'buttons': [(0, 0, 'Продолжить оплату счетов', 'slot:open_invoices', None, None),
              (1, 0, 'Отменить и создать новый', 'slot:cancel_open', None, None),
              (2, 0, '⬅️ Другой способ', 'sys:topup', 'danger', '5249324237650414347')]},
 {'key': 'topup_limit_expiring',
  'title': 'Счёт: неоплаченные скоро истекут',
  'text': 'Неоплаченные счета скоро истекут.',
  'buttons': [(0, 0, 'Продолжить оплату счетов', 'slot:open_invoices', None, None),
              (1, 0, 'Отменить и создать новый', 'slot:cancel_open', None, None),
              (2, 0, '⬅️ Другой способ', 'sys:topup', 'danger', '5249324237650414347')]}]

# These buttons were built by the bot with an admin-set look; the look moves onto the button.
LOOKS = {'sys:pay_go': 'pay_go', 'sys:check_topup': 'pay_check',
         'sys:topup_again': 'pay_new', 'sys:topup': 'pay_back'}


def _setting(bind, key: str) -> str | None:
    row = bind.execute(sa.text('SELECT value FROM settings WHERE "key" = :k'), {'k': key}).first()
    return None if row is None else row[0]


def _add_buttons(bind, screen_id: int, buttons) -> None:
    for row, pos, text, action, style, icon in buttons:
        look = LOOKS.get(action)
        if look is not None:  # an explicit admin choice wins over the default ("" means none)
            set_style = _setting(bind, f'look_style:{look}')
            set_icon = _setting(bind, f'look_icon:{look}')
            style = style if set_style is None else (set_style or None)
            icon = icon if set_icon is None else (set_icon or None)
        bind.execute(
            sa.text(
                'INSERT INTO buttons (screen_id, row, pos, text, action, style, '
                'icon_emoji_id, visible) VALUES (:s, :row, :pos, :text, :action, :style, '
                ':icon, 1)'
            ),
            {'s': screen_id, 'row': row, 'pos': pos, 'text': text, 'action': action,
             'style': style, 'icon': icon},
        )


def _invoice_buttons(bind) -> None:
    """The invoice screen had no buttons of its own: the bot's three go above any the admin
    added, as they were shown before. Nothing happens once one of them is there."""
    found = bind.execute(
        sa.text('SELECT id FROM screens WHERE "key" = :k'), {'k': INVOICE_KEY}
    ).first()
    if found is None:
        return
    actions = [b[3] for b in INVOICE_BUTTONS]
    have = bind.execute(
        sa.text('SELECT action FROM buttons WHERE screen_id = :s'), {'s': found[0]}
    ).scalars().all()
    if set(actions) & set(have):
        return
    bind.execute(
        sa.text('UPDATE buttons SET row = row + :n WHERE screen_id = :s'),
        {'n': len(INVOICE_BUTTONS), 's': found[0]},
    )
    _add_buttons(bind, found[0], INVOICE_BUTTONS)


def upgrade() -> None:
    """Buttons for the invoice screen, and the expired/cancelled/open-invoice screens for a
    database seeded before them (they share the invoice screen's photo, as they did).
    A fresh database has no main screen yet: the seed adds those after the migrations."""
    bind = op.get_bind()
    _invoice_buttons(bind)
    if not bind.execute(sa.text('SELECT 1 FROM screens WHERE "key" = :k'), {'k': 'main'}).first():
        return
    photo = bind.execute(
        sa.text('SELECT photo_file_id FROM screens WHERE "key" = :k'), {'k': INVOICE_KEY}
    ).scalar()
    for screen in SCREENS:
        k = {'k': screen['key']}
        if bind.execute(sa.text('SELECT 1 FROM screens WHERE "key" = :k'), k).first():
            continue
        bind.execute(
            sa.text(
                'INSERT INTO screens ("key", title, text, entities, photo_file_id) '
                "VALUES (:k, :title, :text, '[]', :photo)"
            ),
            {**k, 'title': screen['title'], 'text': screen['text'], 'photo': photo},
        )
        screen_id = bind.execute(
            sa.text('SELECT id FROM screens WHERE "key" = :k'), k
        ).scalar_one()
        _add_buttons(bind, screen_id, screen['buttons'])


def downgrade() -> None:
    """Remove the new screens (their buttons and versions go with them) and the invoice
    screen's bot buttons."""
    bind = op.get_bind()
    ids = 'SELECT id FROM screens WHERE "key" = :k'
    for screen in SCREENS:
        k = {'k': screen['key']}
        bind.execute(sa.text(f'DELETE FROM buttons WHERE screen_id IN ({ids})'), k)
        bind.execute(sa.text(f'DELETE FROM screen_versions WHERE screen_id IN ({ids})'), k)
        bind.execute(sa.text('DELETE FROM screens WHERE "key" = :k'), k)
    for button in INVOICE_BUTTONS:
        bind.execute(
            sa.text(f'DELETE FROM buttons WHERE action = :a AND screen_id IN ({ids})'),
            {'a': button[3], 'k': INVOICE_KEY},
        )

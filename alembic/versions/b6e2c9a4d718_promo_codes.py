"""promo codes: a percent off one purchase, scopes, limits, who used them; the old ones converted

What this changes in the data (a few rows, no table is dropped):
- promo codes of a fixed dollar amount cannot become percent codes: they are DELETED (and the
  notifications' link to them is cleared); a notification rule that handed such codes out is
  switched off with its discount set to 0, so nobody gets a code the owner did not choose;
- every percent code is kept: it now works for every kind of goods, once per person, and its end
  moves from the shop's local time to UTC (a code made by hand ends at the end of its last day);
- the column `promo_codes.kind` and `auto_notices.promo_kind` go, `value` is renamed `percent`;
- the table `promo_uses` (who used a code, when) is new and empty;
- the old «🎟 Активация промокода» screen and button and the settings only they used are removed:
  a code is entered on the payment screen now («🏷 Ввести промокод», added to the «Оплата» screen);
- a notification's buttons that opened the old screen open «🎬 Купить видео», and a notification
  text still worded as the factory made it is reworded to match.

Revision ID: b6e2c9a4d718
Revises: a9d3e7b1c405
Create Date: 2026-11-07 16:00:00.000000

"""
import json
from datetime import UTC, datetime, time
from typing import Sequence, Union
from zoneinfo import ZoneInfo

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b6e2c9a4d718'
down_revision: Union[str, Sequence[str], None] = 'a9d3e7b1c405'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SHOP_TZ = ZoneInfo('Europe/Moscow')
SCOPES = ['video', 'full_access', 'game_tries']
OLD_NOTICE_TEXT = (
    '🎁 Специально для вас — скидка {discount} на первую покупку!\n\n'
    'Нажмите на промокод ниже, чтобы скопировать, и вставьте его в '
    '«Профиль → 🎟 Активация промокода» перед оплатой.'
)
NEW_NOTICE_TEXT = (
    '🎁 Специально для вас — скидка {discount} на первую покупку!\n\n'
    'Нажмите на промокод ниже, чтобы скопировать. На экране оплаты нажмите '
    '«🏷 Ввести промокод» и вставьте его.'
)
NEW_NOTICE_TEXTS = {
    'en': '🎁 Especially for you — {discount} off your first purchase!\n\nTap the promo code below to copy it. On the payment screen tap «🏷 Enter promo code» and paste it.',
    'de': '🎁 Nur für Sie — {discount} Rabatt auf Ihren ersten Kauf!\n\nTippen Sie auf den Gutscheincode unten, um ihn zu kopieren. Tippen Sie auf dem Zahlungsbildschirm auf «🏷 Gutscheincode eingeben» und fügen Sie ihn ein.',
    'fr': "🎁 Rien que pour vous — {discount} de réduction sur votre premier achat !\n\nTouchez le code promo ci-dessous pour le copier. Sur l'écran de paiement, touchez «🏷 Saisir un code promo» et collez-le.",
    'es': '🎁 Especialmente para ti: ¡{discount} de descuento en tu primera compra!\n\nToca el código promocional de abajo para copiarlo. En la pantalla de pago toca «🏷 Introducir código» y pégalo.',
    'it': '🎁 Solo per te: {discount} di sconto sul primo acquisto!\n\nTocca il codice promo qui sotto per copiarlo. Nella schermata di pagamento tocca «🏷 Inserisci codice promo» e incollalo.',
    'pt': '🎁 Especialmente para você — {discount} de desconto na primeira compra!\n\nToque no código promocional abaixo para copiá-lo. Na tela de pagamento, toque em «🏷 Inserir código» e cole-o.',
    'pl': '🎁 Specjalnie dla Ciebie — {discount} zniżki na pierwszy zakup!\n\nDotknij kodu promocyjnego poniżej, aby go skopiować. Na ekranie płatności dotknij «🏷 Wpisz kod promocyjny» i wklej go.',
    'nl': '🎁 Speciaal voor jou — {discount} korting op je eerste aankoop!\n\nTik op de promocode hieronder om hem te kopiëren. Tik op het betaalscherm op «🏷 Promocode invoeren» en plak hem.',
    'uk': '🎁 Спеціально для вас — знижка {discount} на першу покупку!\n\nНатисніть на промокод нижче, щоб скопіювати. На екрані оплати натисніть «🏷 Ввести промокод» і вставте його.',
    'tr': '🎁 Size özel — ilk alışverişinizde {discount} indirim!\n\nKopyalamak için aşağıdaki promosyon koduna dokunun. Ödeme ekranında «🏷 Promosyon kodu gir» düğmesine dokunup kodu yapıştırın.',
    'ar': '🎁 خصيصًا لك — خصم {discount} على أول عملية شراء!\n\nاضغط على الرمز الترويجي أدناه لنسخه. في شاشة الدفع اضغط «🏷 إدخال رمز الخصم» والصقه.',
}
OLD_NOTICE_BUTTON = '🎟 Ввести промокод'
NEW_NOTICE_BUTTON = '🎬 Купить видео'
NEW_PAY_BUTTONS = (
    ('🎁 Получить бесплатно', 'sys:pay_free', 'success'),  # shown only at a 100% promo code
    ('🏷 Ввести промокод', 'sys:promo_enter', None),
    ('✖️ Убрать промокод', 'sys:promo_clear', None),  # shown only while a code is applied
)
SETTINGS = ('promo_enabled', 'label_promo')
NOTICE_SCREENS = 'SELECT s.id FROM screens s JOIN auto_notices n ON n.screen_key = s."key"'
PROMO_SCREEN = 'SELECT id FROM screens WHERE "key" = \'promo\''


def _to_utc(raw: str, by_hand: bool) -> str:
    """A stored local end of a code as UTC: a code made by hand lasted its whole last day."""
    local = datetime.fromisoformat(raw)
    if by_hand:
        local = datetime.combine(local.date(), time(23, 59, 59))
    return local.replace(tzinfo=SHOP_TZ).astimezone(UTC).replace(tzinfo=None).isoformat(sep=' ')


def _convert_codes() -> None:
    bind = op.get_bind()
    fixed = "SELECT id FROM promo_codes WHERE kind <> 'percent'"
    bind.execute(sa.text(f'UPDATE notice_sends SET promo_id = NULL WHERE promo_id IN ({fixed})'))
    bind.execute(sa.text("DELETE FROM promo_codes WHERE kind <> 'percent'"))
    bind.execute(
        sa.text("UPDATE auto_notices SET promo_value = 0, enabled = 0 WHERE promo_kind <> 'percent'")
    )
    rows = bind.execute(
        sa.text('SELECT id, expires_at, owner_id FROM promo_codes WHERE expires_at IS NOT NULL')
    ).all()
    for code_id, ends, owner_id in rows:
        bind.execute(
            sa.text('UPDATE promo_codes SET expires_at = :ends WHERE id = :id'),
            {'ends': _to_utc(str(ends), owner_id is None), 'id': code_id},
        )


def _schema() -> None:
    with op.batch_alter_table('promo_codes') as batch:
        batch.alter_column(
            'value', new_column_name='percent', existing_type=sa.Integer(), existing_nullable=False
        )
        batch.drop_column('kind')
        batch.add_column(sa.Column('scopes', sa.JSON(), server_default='[]', nullable=False))
        batch.add_column(sa.Column('per_user', sa.Integer(), nullable=True))
        batch.add_column(
            sa.Column(
                'created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False
            )
        )
    with op.batch_alter_table('auto_notices') as batch:
        batch.drop_column('promo_kind')
    op.get_bind().execute(
        sa.text('UPDATE promo_codes SET scopes = :scopes, per_user = 1'), {'scopes': json.dumps(SCOPES)}
    )
    op.create_table(
        'promo_uses',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('promo_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.BigInteger(), nullable=False),
        sa.Column('invoice_id', sa.Integer(), nullable=True),
        sa.Column('used_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.ForeignKeyConstraint(['promo_id'], ['promo_codes.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['invoice_id'], ['invoices.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('invoice_id'),
    )
    op.create_index('ix_promo_uses_promo_id', 'promo_uses', ['promo_id'])
    op.create_index('ix_promo_uses_user_id', 'promo_uses', ['user_id'])


def _notifications() -> None:
    bind = op.get_bind()
    bind.execute(
        sa.text(
            "UPDATE buttons SET action = 'sys:videos', "
            "texts = CASE WHEN text = :old THEN '{}' ELSE texts END, "
            "text = CASE WHEN text = :old THEN :new ELSE text END "
            f"WHERE action = 'sys:promo' AND screen_id IN ({NOTICE_SCREENS})"
        ),
        {'old': OLD_NOTICE_BUTTON, 'new': NEW_NOTICE_BUTTON},
    )
    texts = {lang: {'text': text, 'entities': []} for lang, text in NEW_NOTICE_TEXTS.items()}
    bind.execute(
        sa.text(
            'UPDATE screens SET text = :new, texts = :texts '
            f"WHERE id IN ({NOTICE_SCREENS}) AND text = :old AND entities IN ('[]', '')"
        ),
        {'new': NEW_NOTICE_TEXT, 'old': OLD_NOTICE_TEXT, 'texts': json.dumps(texts)},
    )


def _compact_rows(bind, screen_id: int) -> None:
    """The rows of a screen that lost buttons are numbered 0, 1, 2... again."""
    rows = bind.execute(
        sa.text('SELECT DISTINCT row FROM buttons WHERE screen_id = :s ORDER BY row'),
        {'s': screen_id},
    ).all()
    for new, (old,) in enumerate(rows):
        if new != old:
            bind.execute(
                sa.text('UPDATE buttons SET row = :new WHERE screen_id = :s AND row = :old'),
                {'new': new, 's': screen_id, 'old': old},
            )


def _screens() -> None:
    bind = op.get_bind()
    for table in ('buttons', 'screen_versions'):
        bind.execute(sa.text(f'DELETE FROM {table} WHERE screen_id IN ({PROMO_SCREEN})'))
    bind.execute(sa.text('DELETE FROM screens WHERE "key" = \'promo\''))
    bind.execute(sa.text("DELETE FROM buttons WHERE action IN ('sys:promo', 'screen:promo')"))
    for (screen_id,) in bind.execute(sa.text('SELECT id FROM screens')).all():
        _compact_rows(bind, screen_id)
    _pay_buttons(bind)


def _pay_buttons(bind) -> None:
    """The three new buttons go above «⬅️ Назад» of the payment screen (and below the rest)."""
    pay = bind.execute(sa.text('SELECT id FROM screens WHERE "key" = \'pay\'')).scalar()
    if pay is None:
        return  # not seeded yet: the start-up seed makes the screen with them
    own = {'s': pay}
    if bind.execute(
        sa.text("SELECT COUNT(*) FROM buttons WHERE screen_id = :s AND action = 'sys:promo_enter'"), own
    ).scalar():
        return
    first = bind.execute(
        sa.text("SELECT MIN(row) FROM buttons WHERE screen_id = :s AND action = 'sys:pay_back'"), own
    ).scalar()
    if first is None:
        first = bind.execute(
            sa.text('SELECT COALESCE(MAX(row), -1) + 1 FROM buttons WHERE screen_id = :s'), own
        ).scalar()
    bind.execute(
        sa.text('UPDATE buttons SET row = row + :n WHERE screen_id = :s AND row >= :first'),
        {'n': len(NEW_PAY_BUTTONS), 's': pay, 'first': first},
    )
    for offset, (text, action, style) in enumerate(NEW_PAY_BUTTONS):
        bind.execute(
            sa.text(
                'INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, visible) '
                "VALUES (:s, :row, 0, :text, '{}', :action, :style, 1)"
            ),
            {'s': pay, 'row': first + offset, 'text': text, 'action': action, 'style': style},
        )


def _settings() -> None:
    bind = op.get_bind()
    for key in SETTINGS:
        bind.execute(
            sa.text(
                'DELETE FROM settings WHERE "key" IN (:k, :e) OR "key" LIKE :l OR "key" LIKE :le'
            ),
            {'k': key, 'e': f'{key}_entities', 'l': f'{key}@%', 'le': f'{key}@%_entities'},
        )


def upgrade() -> None:
    _convert_codes()
    _schema()
    _notifications()
    _screens()
    _settings()


def downgrade() -> None:
    """The columns come back with defaults; the deleted codes and screens, and the clock the
    ends were converted to, are not restored."""
    op.drop_index('ix_promo_uses_user_id', table_name='promo_uses')
    op.drop_index('ix_promo_uses_promo_id', table_name='promo_uses')
    op.drop_table('promo_uses')
    with op.batch_alter_table('auto_notices') as batch:
        batch.add_column(
            sa.Column('promo_kind', sa.String(length=8), server_default='percent', nullable=False)
        )
    with op.batch_alter_table('promo_codes') as batch:
        batch.drop_column('created_at')
        batch.drop_column('per_user')
        batch.drop_column('scopes')
        batch.add_column(sa.Column('kind', sa.String(length=8), server_default='percent', nullable=False))
        batch.alter_column(
            'percent', new_column_name='value', existing_type=sa.Integer(), existing_nullable=False
        )

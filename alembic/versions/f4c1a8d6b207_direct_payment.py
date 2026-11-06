"""direct payment: invoices for any priced item; the top-up screens and settings go away

Every purchase is now paid straight away with Telegram Stars or CryptoBot, so the bot keeps an
`invoices` table (what is being bought, both prices, how it is paid, whether it is delivered)
and `stars_payments.invoice_id` says which invoice a stars payment paid. Nothing is deleted from
the balance side here: `topups`, `balance_ops` and the balance columns stay untouched, unused;
a later migration drops them.

The screens and buttons of the top-up and the balance history, and the two old video payment
screens (replaced by the common «Оплата» and «Счёт на оплату» that the seed adds at start-up),
are removed together with the settings only they used.

Revision ID: f4c1a8d6b207
Revises: e1b7d4a9c352
Create Date: 2026-11-07 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f4c1a8d6b207'
down_revision: Union[str, Sequence[str], None] = 'e1b7d4a9c352'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SCREENS = (
    'video_confirm', 'video_invoice', 'topup', 'topup_amount', 'topup_invoice', 'topup_expired',
    'topup_cancelled', 'topup_limit', 'topup_limit_expiring', 'balance_history',
)
# Buttons of the screens that stay: they opened the removed screens or started their actions.
ACTIONS = (
    'sys:balance_history', 'sys:topup', 'sys:topup_cryptobot', 'sys:topup_stars', 'sys:topup_sbp',
    'sys:check_topup', 'sys:topup_again', 'sys:video_stars', 'sys:video_balance',
    'slot:balance_pages', 'slot:amounts', 'slot:open_invoices', 'slot:cancel_open',
    *(f'screen:{key}' for key in SCREENS),
)
SETTINGS = ('topup_min_usd', 'topup_amounts', 'star_price_usd', 'label_profile_balance')
OLD_GAMES_TEXT = (
    '🎰 Испытай удачу\n\n'
    'Колесо фортуны, кости и сапёр. Первая попытка в каждой игре — бесплатно, '
    'дальше выбирайте ставку: чем выше, тем ценнее призы.'
)
NEW_GAMES_TEXT = (
    '🎰 Испытай удачу\n\n'
    'Колесо фортуны, кости и сапёр. В каждой игре — бесплатная попытка, а призы — видео из архива.'
)


def _tables() -> None:
    op.create_table(
        'invoices',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.BigInteger(), nullable=False),
        sa.Column('kind', sa.String(length=16), nullable=False),
        sa.Column('item', sa.Integer(), nullable=False),
        sa.Column('method', sa.String(length=16), nullable=False),
        sa.Column('status', sa.String(length=16), nullable=False),
        sa.Column('cents', sa.Integer(), nullable=False),
        sa.Column('stars', sa.Integer(), nullable=False),
        sa.Column('discount_pct', sa.Integer(), server_default='0', nullable=False),
        sa.Column('promo_code', sa.String(length=32), nullable=True),
        sa.Column('external_id', sa.String(length=128), nullable=True),
        sa.Column('pay_url', sa.String(length=512), nullable=True),
        sa.Column('stars_charge_id', sa.String(length=128), nullable=True),
        sa.Column('order_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.Column('expires_at', sa.DateTime(), nullable=True),
        sa.Column('paid_at', sa.DateTime(), nullable=True),
        sa.Column('delivered_at', sa.DateTime(), nullable=True),
        sa.Column('notified_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['order_id'], ['orders.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('external_id'),
        sa.UniqueConstraint('stars_charge_id'),
    )
    op.create_index('ix_invoices_user_id_status', 'invoices', ['user_id', 'status'])
    with op.batch_alter_table('stars_payments') as batch:
        batch.add_column(sa.Column('invoice_id', sa.Integer(), nullable=True))
        batch.create_foreign_key(
            'fk_stars_payments_invoice_id_invoices', 'invoices', ['invoice_id'], ['id'],
            ondelete='SET NULL',
        )


def _screens() -> None:
    bind = op.get_bind()
    marks = ', '.join(f':k{i}' for i in range(len(SCREENS)))
    keys = {f'k{i}': key for i, key in enumerate(SCREENS)}
    ids = f'SELECT id FROM screens WHERE "key" IN ({marks})'
    for table in ('buttons', 'screen_versions'):
        bind.execute(sa.text(f'DELETE FROM {table} WHERE screen_id IN ({ids})'), keys)
    bind.execute(sa.text(f'DELETE FROM screens WHERE "key" IN ({marks})'), keys)
    marks = ', '.join(f':a{i}' for i in range(len(ACTIONS)))
    bind.execute(
        sa.text(f'DELETE FROM buttons WHERE action IN ({marks})'),
        {f'a{i}': action for i, action in enumerate(ACTIONS)},
    )
    _compact_rows(bind)
    bind.execute(
        sa.text("UPDATE screens SET text = :new, texts = '{}' WHERE \"key\" = 'games' AND text = :old"),
        {'new': NEW_GAMES_TEXT, 'old': OLD_GAMES_TEXT},
    )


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
    _tables()
    _screens()
    _settings()


def downgrade() -> None:
    """The invoices go; the removed screens and settings are not brought back."""
    with op.batch_alter_table('stars_payments') as batch:
        batch.drop_constraint('fk_stars_payments_invoice_id_invoices', type_='foreignkey')
        batch.drop_column('invoice_id')
    op.drop_index('ix_invoices_user_id_status', table_name='invoices')
    op.drop_table('invoices')

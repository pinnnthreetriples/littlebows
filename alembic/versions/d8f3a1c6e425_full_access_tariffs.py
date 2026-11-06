"""«💎 Полный доступ»: the tariffs, who bought which, the placeholder screen becomes the list

For a database seeded before, this migration:
- creates the tables `full_access_tariffs` and `tariff_purchases`;
- adds the five placeholder tariffs «Тариф 1»..«Тариф 5» (no link, no prices: buyers do not see them
  until the owner fills them in) and remembers it in the setting `tariffs_seeded`, so a tariff the
  owner deletes never comes back;
- turns the «Полный доступ» screen into the list of tariffs: its text, while it is still the
  factory's «Скоро здесь появятся тарифы», becomes «Выберите тариф:», and it gets the button block
  of the tariffs on top. The text moves to the new screen «full_access_soon», which the seed adds
  at start-up together with the other new screens (the empty list shows it).
Nothing is removed and no data is rewritten besides that one screen text.

Revision ID: d8f3a1c6e425
Revises: c3d8f1a5e692
Create Date: 2026-11-07 19:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd8f3a1c6e425'
down_revision: Union[str, Sequence[str], None] = 'c3d8f1a5e692'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# As seeded (services/seed_data.py), frozen here.
TARIFFS = tuple(f'Тариф {n}' for n in range(1, 6))
TARIFF_DESCRIPTION = 'Описание тарифа. Измените его в админке.'
OLD_TEXT = '💎 Полный доступ\n\nСкоро здесь появятся тарифы.'
NEW_TEXT = '💎 Полный доступ\n\nВыберите тариф:'
SLOT = ('Тарифы', 'slot:tariffs')


def _tables() -> None:
    op.create_table(
        'full_access_tariffs',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=64), nullable=False),
        sa.Column('names', sa.JSON(), server_default='{}', nullable=False),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('entities', sa.JSON(), server_default='[]', nullable=False),
        sa.Column('texts', sa.JSON(), server_default='{}', nullable=False),
        sa.Column('url', sa.String(length=512), nullable=True),
        sa.Column('price_stars', sa.Integer(), nullable=False),
        sa.Column('price_cents', sa.Integer(), nullable=False),
        sa.Column('enabled', sa.Boolean(), nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_table(
        'tariff_purchases',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.BigInteger(), nullable=False),
        sa.Column('tariff_id', sa.Integer(), nullable=True),
        sa.Column('tariff_name', sa.String(length=64), nullable=False),
        sa.Column('url', sa.String(length=512), nullable=False),
        sa.Column('method', sa.String(length=16), nullable=False),
        sa.Column('cents', sa.Integer(), nullable=False),
        sa.Column('stars', sa.Integer(), nullable=False),
        sa.Column('promo_code', sa.String(length=32), nullable=True),
        sa.Column('invoice_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['tariff_id'], ['full_access_tariffs.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['invoice_id'], ['invoices.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('invoice_id'),
    )
    op.create_index('ix_tariff_purchases_user_id', 'tariff_purchases', ['user_id'])
    op.create_index('ix_tariff_purchases_tariff_id', 'tariff_purchases', ['tariff_id'])


def _seed(bind) -> None:
    if bind.execute(sa.text("SELECT 1 FROM settings WHERE \"key\" = 'tariffs_seeded'")).first():
        return
    for position, name in enumerate(TARIFFS, start=1):
        bind.execute(
            sa.text(
                'INSERT INTO full_access_tariffs (position, name, description, price_stars, '
                'price_cents, enabled) VALUES (:p, :name, :description, 0, 0, 1)'
            ),
            {'p': position, 'name': name, 'description': TARIFF_DESCRIPTION},
        )
    bind.execute(sa.text("INSERT INTO settings (\"key\", value) VALUES ('tariffs_seeded', '1')"))


def _screen(bind) -> None:
    screen_id = bind.execute(sa.text('SELECT id FROM screens WHERE "key" = \'full_access\'')).scalar()
    if screen_id is None:  # a fresh database: the seed makes the screen
        return
    bind.execute(
        sa.text("UPDATE screens SET text = :new, texts = '{}' WHERE id = :s AND text = :old"),
        {'new': NEW_TEXT, 'old': OLD_TEXT, 's': screen_id},
    )
    has_slot = bind.execute(
        sa.text('SELECT 1 FROM buttons WHERE screen_id = :s AND action = :a'),
        {'s': screen_id, 'a': SLOT[1]},
    ).first()
    if has_slot:
        return
    bind.execute(sa.text('UPDATE buttons SET row = row + 1 WHERE screen_id = :s'), {'s': screen_id})
    bind.execute(
        sa.text(
            'INSERT INTO buttons (screen_id, row, pos, text, action, visible) '
            'VALUES (:s, 0, 0, :text, :action, 1)'
        ),
        {'s': screen_id, 'text': SLOT[0], 'action': SLOT[1]},
    )


def upgrade() -> None:
    _tables()
    bind = op.get_bind()
    _seed(bind)
    _screen(bind)


def downgrade() -> None:
    """The tariffs and their purchases are dropped; the screen keeps its button block."""
    op.drop_index('ix_tariff_purchases_tariff_id', table_name='tariff_purchases')
    op.drop_index('ix_tariff_purchases_user_id', table_name='tariff_purchases')
    op.drop_table('tariff_purchases')
    op.drop_table('full_access_tariffs')
    op.get_bind().execute(sa.text("DELETE FROM settings WHERE \"key\" = 'tariffs_seeded'"))

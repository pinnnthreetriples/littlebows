"""DELETES DATA: drops the catalog, the channel copier and referrals, and the old orders

Removes for good:
- the tables `products`, `stock_items` and `copier_tasks` with everything in them;
- `users.referrer_id` and `users.ref_earned_cents`, `orders.ref_bonus_cents`;
- `orders.product_id` and `orders.stock_fields`, `games.free_product_id`, `game_plays.product_id`;
- every order that is not a video purchase or a video prize: catalog orders and game prizes that
  were products (goods, keys and all). Video orders (the ones with issued links) are kept;
- the look settings of the removed list of products.

Balance journal rows and game plays of the deleted orders stay, with no order attached.
Downgrade brings back the empty tables and the columns, not the data.

Revision ID: e1b7d4a9c352
Revises: c9e5a2d7f481
Create Date: 2026-11-07 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e1b7d4a9c352'
down_revision: Union[str, Sequence[str], None] = 'c9e5a2d7f481'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# An order the video purchases and the game prizes of now never make: a catalog order, or an old
# game prize that was a product. A video order is kept even if its links were removed since.
OLD_ORDER = (
    "(source = 'shop' OR product_id IS NOT NULL OR (source = 'game' AND NOT EXISTS ("
    'SELECT 1 FROM video_issues WHERE video_issues.order_id = orders.id)))'
)
OLD_ORDER_IDS = f'SELECT id FROM orders WHERE {OLD_ORDER}'
PRIZE_INDEX = 'uq_game_plays_free'


def _delete_old_orders() -> None:
    bind = op.get_bind()
    for table in ('balance_ops', 'game_plays', 'video_issues'):
        bind.execute(
            sa.text(f'UPDATE {table} SET order_id = NULL WHERE order_id IN ({OLD_ORDER_IDS})')
        )
    bind.execute(sa.text(f'DELETE FROM orders WHERE {OLD_ORDER}'))


def _drop_columns() -> None:
    op.drop_index(PRIZE_INDEX, table_name='game_plays')  # batch mode would lose its WHERE
    with op.batch_alter_table('game_plays') as batch:
        batch.drop_column('product_id')
    op.create_index(
        PRIZE_INDEX, 'game_plays', ['user_id', 'game_id'], unique=True,
        sqlite_where=sa.text('free = 1'), postgresql_where=sa.text('free = 1'),
    )
    with op.batch_alter_table('games') as batch:
        batch.drop_column('free_product_id')
    with op.batch_alter_table('orders') as batch:
        batch.drop_column('product_id')
        batch.drop_column('stock_fields')
        batch.drop_column('ref_bonus_cents')
    with op.batch_alter_table('users') as batch:
        batch.drop_column('referrer_id')
        batch.drop_column('ref_earned_cents')


def upgrade() -> None:
    _delete_old_orders()
    _drop_columns()
    op.drop_table('stock_items')
    op.drop_table('copier_tasks')
    op.drop_table('products')
    op.get_bind().execute(
        sa.text('DELETE FROM settings WHERE "key" LIKE :pattern'), {'pattern': 'look_%:items'}
    )


def _create_tables() -> None:
    op.create_table(
        'products',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=64), nullable=False),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('entities', sa.JSON(), nullable=False),
        sa.Column('photo_file_id', sa.String(length=256), nullable=True),
        sa.Column('price_cents', sa.Integer(), nullable=False),
        sa.Column('delivery', sa.String(length=8), nullable=False),
        sa.Column('sort', sa.Integer(), nullable=False),
        sa.Column('active', sa.Boolean(), nullable=False),
        sa.Column('style', sa.String(length=16), nullable=True),
        sa.Column('icon_emoji_id', sa.String(length=64), nullable=True),
        sa.Column('name_entities', sa.JSON(), server_default='[]', nullable=False),
        sa.Column('stock_fields', sa.JSON(), server_default='[]', nullable=False),
        sa.Column('file_id', sa.String(length=256), nullable=True),
        sa.Column('file_name', sa.String(length=128), nullable=True),
        sa.Column('video_file_id', sa.String(length=256), nullable=True),
        sa.Column('texts', sa.JSON(), server_default='{}', nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_table(
        'stock_items',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('product_id', sa.Integer(), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('order_id', sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(['order_id'], ['orders.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['product_id'], ['products.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_table(
        'copier_tasks',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.BigInteger(), nullable=False),
        sa.Column('source', sa.String(length=256), nullable=False),
        sa.Column('target', sa.String(length=256), nullable=False),
        sa.Column('limit_count', sa.Integer(), nullable=True),
        sa.Column('media_filter', sa.String(length=32), server_default='all', nullable=False),
        sa.Column('status', sa.String(length=32), server_default='pending', nullable=False),
        sa.Column('copied_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('failed_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('skipped_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.Column('finished_at', sa.DateTime(), nullable=True),
        sa.Column('preset', sa.String(length=32), server_default='safe', nullable=False),
        sa.Column('clear_mode', sa.String(length=16), server_default='none', nullable=False),
        sa.Column('filter_data', sa.JSON(), nullable=True),
        sa.Column('writer_kind', sa.String(length=8), nullable=True),
        sa.Column('last_source_id', sa.Integer(), nullable=True),
        sa.Column('delete_before_id', sa.Integer(), nullable=True),
        sa.Column('emoji_stripped', sa.Integer(), server_default='0', nullable=False),
        sa.Column('started_at', sa.DateTime(), nullable=True),
        sa.Column('charged_cents', sa.Integer(), server_default='0', nullable=False),
        sa.Column('refunded_cents', sa.Integer(), server_default='0', nullable=False),
        sa.Column('total_count', sa.Integer(), nullable=True),
        sa.Column('done_posts', sa.Integer(), server_default='0', nullable=False),
        sa.Column('pace_seconds', sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )


def downgrade() -> None:
    """The tables and the columns come back empty: the data is gone with this migration."""
    _create_tables()
    with op.batch_alter_table('users') as batch:
        batch.add_column(sa.Column('referrer_id', sa.BigInteger(), nullable=True))
        batch.add_column(
            sa.Column('ref_earned_cents', sa.Integer(), server_default='0', nullable=False)
        )
        batch.create_foreign_key(
            'fk_users_referrer_id_users', 'users', ['referrer_id'], ['id'], ondelete='SET NULL'
        )
    with op.batch_alter_table('orders') as batch:
        batch.add_column(sa.Column('product_id', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('stock_fields', sa.JSON(), server_default='[]', nullable=False))
        batch.add_column(
            sa.Column('ref_bonus_cents', sa.Integer(), server_default='0', nullable=False)
        )
        batch.create_foreign_key(
            'fk_orders_product_id_products', 'products', ['product_id'], ['id'], ondelete='SET NULL'
        )
    with op.batch_alter_table('games') as batch:
        batch.add_column(sa.Column('free_product_id', sa.Integer(), nullable=True))
        batch.create_foreign_key(
            'fk_games_free_product_id_products', 'products', ['free_product_id'], ['id'],
            ondelete='SET NULL',
        )
    op.drop_index(PRIZE_INDEX, table_name='game_plays')
    with op.batch_alter_table('game_plays') as batch:
        batch.add_column(sa.Column('product_id', sa.Integer(), nullable=True))
        batch.create_foreign_key(
            'fk_game_plays_product_id_products', 'products', ['product_id'], ['id'],
            ondelete='SET NULL',
        )
    op.create_index(
        PRIZE_INDEX, 'game_plays', ['user_id', 'game_id'], unique=True,
        sqlite_where=sa.text('free = 1'), postgresql_where=sa.text('free = 1'),
    )

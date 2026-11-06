"""games with product prizes

Three games (wheel, dice, mines), their stake tiers, prize pools and plays, and the order's
source. The games are seeded switched off, with three stake tiers each.

Revision ID: c8f2a6d9e413
Revises: a7d2e5f19c36
Create Date: 2026-11-06 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c8f2a6d9e413'
down_revision: Union[str, Sequence[str], None] = 'a7d2e5f19c36'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

GAMES = (('wheel', 'Колесо фортуны'), ('dice', 'Кости'), ('mines', 'Сапёр'))
TIERS = (('Бронза', 100), ('Серебро', 300), ('Золото', 1000))


def upgrade() -> None:
    op.create_table(
        'games',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('kind', sa.String(length=8), nullable=False),
        sa.Column('title', sa.String(length=64), nullable=False),
        sa.Column('enabled', sa.Boolean(), nullable=False),
        sa.Column('sort', sa.Integer(), nullable=False),
        sa.Column('free_product_id', sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(['free_product_id'], ['products.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('kind'),
    )
    op.create_table(
        'game_tiers',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('game_id', sa.Integer(), nullable=False),
        sa.Column('level', sa.Integer(), nullable=False),
        sa.Column('title', sa.String(length=32), nullable=False),
        sa.Column('price_cents', sa.Integer(), nullable=False),
        sa.Column('enabled', sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(['game_id'], ['games.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_table(
        'game_prizes',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('tier_id', sa.Integer(), nullable=False),
        sa.Column('product_id', sa.Integer(), nullable=False),
        sa.Column('weight', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['tier_id'], ['game_tiers.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['product_id'], ['products.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_table(
        'game_plays',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.BigInteger(), nullable=False),
        sa.Column('game_id', sa.Integer(), nullable=False),
        sa.Column('tier_id', sa.Integer(), nullable=True),
        sa.Column('product_id', sa.Integer(), nullable=True),
        sa.Column('order_id', sa.Integer(), nullable=True),
        sa.Column('price_cents', sa.Integer(), nullable=False),
        sa.Column('free', sa.Boolean(), nullable=False),
        sa.Column('request_id', sa.String(length=64), nullable=False),
        sa.Column('result', sa.JSON(), nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['game_id'], ['games.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['tier_id'], ['game_tiers.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['product_id'], ['products.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['order_id'], ['orders.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('request_id'),
    )
    op.create_index(
        'uq_game_plays_free', 'game_plays', ['user_id', 'game_id'], unique=True,
        sqlite_where=sa.text('free = 1'), postgresql_where=sa.text('free = 1'),
    )
    with op.batch_alter_table('orders') as batch:
        batch.add_column(sa.Column('source', sa.String(length=8), nullable=False, server_default='shop'))
    _seed()


def _seed() -> None:
    conn = op.get_bind()
    for sort, (kind, title) in enumerate(GAMES, start=1):
        conn.execute(
            sa.text(
                'INSERT INTO games (kind, title, enabled, sort) '
                'SELECT :kind, :title, 0, :sort WHERE NOT EXISTS (SELECT 1 FROM games WHERE kind = :kind)'
            ),
            {'kind': kind, 'title': title, 'sort': sort},
        )
        for level, (name, cents) in enumerate(TIERS, start=1):
            conn.execute(
                sa.text(
                    'INSERT INTO game_tiers (game_id, level, title, price_cents, enabled) '
                    'SELECT g.id, :level, :title, :cents, 1 FROM games g WHERE g.kind = :kind '
                    'AND NOT EXISTS (SELECT 1 FROM game_tiers x WHERE x.game_id = g.id AND x.level = :level)'
                ),
                {'kind': kind, 'level': level, 'title': name, 'cents': cents},
            )


def downgrade() -> None:
    op.drop_index('uq_game_plays_free', table_name='game_plays')
    op.drop_table('game_plays')
    op.drop_table('game_prizes')
    op.drop_table('game_tiers')
    op.drop_table('games')
    with op.batch_alter_table('orders') as batch:
        batch.drop_column('source')

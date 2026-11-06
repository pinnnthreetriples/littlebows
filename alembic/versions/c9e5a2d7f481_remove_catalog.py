"""the catalog, the channel copier and referrals leave the bot; game prizes become videos

Game prizes were shop products; now a prize is a number of videos (0: empty) from the video
archive, and the free attempt gives a number of videos too. The screens, buttons and settings of
the removed features go away. The tables of the removed features stay untouched: a later
migration drops them.

Revision ID: c9e5a2d7f481
Revises: a7c4e9b2d813
Create Date: 2026-11-06 23:00:00.000000

"""
import json
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c9e5a2d7f481'
down_revision: Union[str, Sequence[str], None] = 'a7c4e9b2d813'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SCREENS = (
    'catalog', 'product', 'confirm', 'bought', 'referral', 'channel_copier',
    'copier_source', 'copier_target', 'copier_confirm', 'copier_filter',
    'copier_filter_summary', 'copier_started', 'copier_queued', 'copier_status', 'copier_short',
)
# Buttons of the screens that stay: they opened the removed screens or started their actions.
ACTIONS = (
    'sys:catalog', 'sys:referral', 'sys:channel_copier', 'sys:buy', 'sys:pay_balance',
    'sys:back_product', 'sys:copier_new', 'sys:copier_confirm_start', 'sys:copier_confirm_paid',
    'sys:copier_filter_confirm', 'sys:copier_filter_edit', 'sys:copier_filter_cancel',
    'sys:copier_stop', 'slot:items', 'slot:copier_options',
    *(f'screen:{key}' for key in SCREENS),
)
SETTINGS = (
    'copier_price_cents', 'ref_percent', 'per_page', 'price_label', 'label_product',
    'label_total', 'label_balance', 'label_short',
)


def _games() -> None:
    with op.batch_alter_table('game_prizes') as batch:
        batch.add_column(sa.Column('videos_count', sa.Integer(), nullable=False, server_default='1'))
        batch.drop_column('product_id')
    with op.batch_alter_table('games') as batch:
        batch.add_column(sa.Column('free_videos', sa.Integer(), nullable=True))
    op.execute('UPDATE games SET free_videos = 1 WHERE free_product_id IS NOT NULL')
    with op.batch_alter_table('game_plays') as batch:
        batch.add_column(sa.Column('videos_count', sa.Integer(), nullable=False, server_default='0'))
    op.execute('UPDATE game_plays SET videos_count = 1 WHERE product_id IS NOT NULL')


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
    bind.execute(sa.text("DELETE FROM buttons WHERE action LIKE 'item:%'"))
    _compact_rows(bind)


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


def _notices() -> None:
    """A rule that waited for the copier to be launched no longer knows that condition."""
    bind = op.get_bind()
    for notice_id, stop_on in bind.execute(sa.text('SELECT id, stop_on FROM auto_notices')).all():
        kinds = json.loads(stop_on) if isinstance(stop_on, str) else list(stop_on or [])
        if 'copier' in kinds:
            bind.execute(
                sa.text('UPDATE auto_notices SET stop_on = :s WHERE id = :i'),
                {'s': json.dumps([k for k in kinds if k != 'copier']), 'i': notice_id},
            )


def upgrade() -> None:
    _games()
    _screens()
    _settings()
    _notices()


def downgrade() -> None:
    """Only the schema comes back: the prizes (videos, not products), the removed screens and the
    settings cannot be rebuilt, so the prizes are emptied for the old, product-based code."""
    op.execute('DELETE FROM game_prizes')
    with op.batch_alter_table('game_prizes') as batch:
        batch.add_column(sa.Column('product_id', sa.Integer(), nullable=False))
        batch.create_foreign_key(
            'fk_game_prizes_product_id', 'products', ['product_id'], ['id'], ondelete='CASCADE'
        )
        batch.drop_column('videos_count')
    with op.batch_alter_table('games') as batch:
        batch.drop_column('free_videos')
    with op.batch_alter_table('game_plays') as batch:
        batch.drop_column('videos_count')

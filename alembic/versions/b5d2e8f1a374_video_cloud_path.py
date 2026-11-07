"""video_links.cloud_path: where an imported video lies in the Mail.ru Cloud

Revision ID: b5d2e8f1a374
Revises: a3e6c9d1f457
Create Date: 2026-11-07 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b5d2e8f1a374'
down_revision: Union[str, Sequence[str], None] = 'a3e6c9d1f457'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('video_links', sa.Column('cloud_path', sa.String(length=1024), nullable=True))
    op.create_index('ix_video_links_cloud_path', 'video_links', ['cloud_path'], unique=True)


def downgrade() -> None:
    op.drop_index('ix_video_links_cloud_path', table_name='video_links')
    op.drop_column('video_links', 'cloud_path')

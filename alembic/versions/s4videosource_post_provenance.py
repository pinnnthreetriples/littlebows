"""Keep verified per-post source provenance without rewriting assets or history."""

from alembic import op
import sqlalchemy as sa

revision = "s4videosource"
down_revision = "s3videostarter"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("video_aliases", sa.Column("channel_id", sa.String(24), nullable=True))
    op.create_index("ix_video_aliases_channel_id", "video_aliases", ["channel_id"])


def downgrade() -> None:
    op.drop_index("ix_video_aliases_channel_id", table_name="video_aliases")
    op.drop_column("video_aliases", "channel_id")

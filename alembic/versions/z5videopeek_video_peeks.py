"""The blurred pieces of the archive's videos (services/peek).

ADDS ONLY: the table `video_peeks`, empty. Nothing that exists is changed. The downgrade drops it.
"""

from alembic import op
import sqlalchemy as sa

revision = "z5videopeek"
down_revision = "z4withdraw"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "video_peeks",
        sa.Column("link_id", sa.Integer(), nullable=False),
        sa.Column("state", sa.String(length=8), nullable=False),
        sa.Column("token", sa.String(length=32), nullable=True),
        sa.Column("file_id", sa.String(length=512), nullable=True),
        sa.Column("size", sa.BigInteger(), nullable=True),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("error", sa.String(length=256), server_default="", nullable=False),
        sa.Column("next_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["link_id"], ["video_links.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("link_id"),
        sa.UniqueConstraint("token"),
    )


def downgrade() -> None:
    op.drop_table("video_peeks")

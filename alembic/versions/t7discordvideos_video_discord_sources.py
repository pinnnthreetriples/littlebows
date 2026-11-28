"""The Discord source of an archive video: a message in the private archive channel."""

from alembic import op
import sqlalchemy as sa

revision = "t7discordvideos"
down_revision = "t6discordidentity"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "video_discord_sources",
        sa.Column("link_id", sa.Integer(), nullable=False),
        sa.Column("guild_id", sa.BigInteger(), nullable=False),
        sa.Column("channel_id", sa.BigInteger(), nullable=False),
        sa.Column("message_id", sa.BigInteger(), nullable=False),
        sa.Column("attachment_filename", sa.String(length=256), nullable=False),
        sa.Column("size", sa.BigInteger(), nullable=False),
        sa.ForeignKeyConstraint(["link_id"], ["video_links.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("link_id"),
    )
    op.create_index("ix_video_discord_sources_channel_id", "video_discord_sources", ["channel_id"])
    op.create_index("ix_video_discord_sources_message_id", "video_discord_sources", ["message_id"])


def downgrade() -> None:
    op.drop_index("ix_video_discord_sources_message_id", table_name="video_discord_sources")
    op.drop_index("ix_video_discord_sources_channel_id", table_name="video_discord_sources")
    op.drop_table("video_discord_sources")

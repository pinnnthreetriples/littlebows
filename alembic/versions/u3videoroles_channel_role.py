"""The role of a video: regular, starter or premium.

Adds `video_links.channel_role` (default 'regular') and marks the videos that are starter-only
today as 'starter'. `starter_only` stays and mirrors the role (`channel_role != 'regular'`), so
older code never sees a premium or a starter video as an ordinary one. Nothing is dropped.
"""

from alembic import op
import sqlalchemy as sa

revision = "u3videoroles"
down_revision = "t9ownerdiscord"
branch_labels = None
depends_on = None


def _columns() -> set[str]:
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns("video_links")}


def upgrade() -> None:
    if "channel_role" not in _columns():
        with op.batch_alter_table("video_links") as batch:
            batch.add_column(
                sa.Column(
                    "channel_role", sa.String(length=8), nullable=False, server_default="regular"
                )
            )
    op.execute(
        sa.text(
            "UPDATE video_links SET channel_role = 'starter' "
            "WHERE starter_only = 1 AND channel_role = 'regular'"
        )
    )


def downgrade() -> None:
    if "channel_role" not in _columns():
        return
    op.execute(sa.text("UPDATE video_links SET starter_only = 1 WHERE channel_role != 'regular'"))
    with op.batch_alter_table("video_links") as batch:
        batch.drop_column("channel_role")

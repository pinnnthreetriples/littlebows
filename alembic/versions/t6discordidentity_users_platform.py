"""One identity: `users.platform`, Discord users get a `users` row, `discord_users.dm_channel_id`."""

from alembic import op
import sqlalchemy as sa

revision = "t6discordidentity"
down_revision = "t5discordusers"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(
            sa.Column("platform", sa.String(length=2), server_default="tg", nullable=False)
        )
    with op.batch_alter_table("discord_users") as batch:
        batch.add_column(sa.Column("dm_channel_id", sa.BigInteger(), nullable=True))
    op.execute(
        "INSERT INTO users (id, username, first_name, lang, banned, blocked, platform)"
        " SELECT d.id, d.username, d.display_name, d.lang, d.banned, 0, 'dc' FROM discord_users d"
        " WHERE d.id NOT IN (SELECT id FROM users)"
    )


def downgrade() -> None:
    # The Discord users keep their `users` rows: orders may refer to them.
    with op.batch_alter_table("discord_users") as batch:
        batch.drop_column("dm_channel_id")
    with op.batch_alter_table("users") as batch:
        batch.drop_column("platform")

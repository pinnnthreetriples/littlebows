"""Discord users: the table `discord_users` for the Discord frontend of the shop."""

from alembic import op
import sqlalchemy as sa

revision = "t5discordusers"
down_revision = "t4prizesnapshot"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "discord_users",
        sa.Column("id", sa.BigInteger(), autoincrement=False, nullable=False),
        sa.Column("username", sa.String(length=64), nullable=True),
        sa.Column("display_name", sa.String(length=128), nullable=False),
        sa.Column("lang", sa.String(length=8), nullable=True),
        sa.Column("locale", sa.String(length=16), nullable=True),
        sa.Column("banned", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("discord_users")

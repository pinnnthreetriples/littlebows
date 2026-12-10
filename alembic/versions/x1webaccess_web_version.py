"""The web version of the bot: the tables `web_access` and `web_guests`.

ADDS ONLY. Two empty tables: who may open the web version and with which code (its hash only),
and the visitors who opened it without Telegram.
The screen «web» comes from the start-up seed, as every screen a database lacks. The chat's
messages live in data/web_chat.db, not here. The downgrade drops the table.
"""

from alembic import op
import sqlalchemy as sa

revision = "x1webaccess"
down_revision = "w2wheelsectors"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "web_access",
        sa.Column(
            "user_id",
            sa.BigInteger(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("code_hash", sa.String(64), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("last_login_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_web_access_code_hash", "web_access", ["code_hash"], unique=True)
    op.create_table(
        "web_guests",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=False),
        sa.Column("merged_into", sa.BigInteger(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("web_guests")
    op.drop_index("ix_web_access_code_hash", "web_access")
    op.drop_table("web_access")

"""The newbie's timed messages go once they have done their job (services/ping_cleanup.py).

ADDS two columns to `newbie_pings`: `message_id` (nullable, the message as sent, until it is
deleted) and `on_site` (0 by default: the message is in Telegram, 1: on the web chat's page).
Rows already there get none: messages sent before stay where they are. No data is changed.

The downgrade drops the two columns.
"""

from alembic import op
import sqlalchemy as sa

revision = "x3pingmessage"
down_revision = "x2videomore"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("newbie_pings") as batch:
        batch.add_column(sa.Column("message_id", sa.BigInteger(), nullable=True))
        batch.add_column(sa.Column("on_site", sa.Boolean(), nullable=False, server_default="0"))


def downgrade() -> None:
    with op.batch_alter_table("newbie_pings") as batch:
        batch.drop_column("on_site")
        batch.drop_column("message_id")

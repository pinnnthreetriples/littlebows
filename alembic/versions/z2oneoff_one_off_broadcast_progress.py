"""The one-off broadcast survives a restart: what is being sent now and how far it has got.

ADDS the table `one_off_broadcasts` (handlers/admin/broadcast_send.py): the admin's draft, the last
person whose turn came and the counts for the report. A row lives while its broadcast is being sent.
Nothing that exists is changed. The downgrade drops the table: a broadcast in the middle then ends
where it is.
"""

from alembic import op
import sqlalchemy as sa

revision = "z2oneoff"
down_revision = "z1gamesoon"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "one_off_broadcasts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("chat_id", sa.BigInteger(), nullable=False),
        sa.Column("message_id", sa.Integer(), nullable=False),
        sa.Column("draft", sa.JSON(), nullable=False),
        sa.Column("cursor", sa.BigInteger(), nullable=False),
        sa.Column("delivered", sa.Integer(), nullable=False),
        sa.Column("blocked", sa.Integer(), nullable=False),
        sa.Column("failed", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("chat_id", "message_id"),
    )


def downgrade() -> None:
    op.drop_table("one_off_broadcasts")

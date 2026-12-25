"""The conversations of the old support, kept in the bot for three days in November 2026, are gone.

DROPS the nine `support_…` tables WITH THEIR ROWS: since t4supportsimple «Поддержка» is a link to the
manager and no code reads or writes them. No other table refers to them. The way down makes the
tables again, empty: the rows are only in the backup made before.
"""

from alembic import op

revision = "zk1nosupport"
down_revision = "zj1prizetold"
branch_labels = None
depends_on = None

# those that refer to others first
TABLES = (
    "support_telegram_refs",
    "support_outbox",
    "support_drafts",
    "support_attachments",
    "support_messages",
    "support_leases",
    "support_events",
    "support_admin_reads",
    "support_threads",
)


def upgrade() -> None:
    for table in TABLES:
        op.drop_table(table)


def downgrade() -> None:
    script = op.get_context().opts["script"]
    script.get_revision("s1supportcore").module.upgrade()  # it makes these tables and nothing else

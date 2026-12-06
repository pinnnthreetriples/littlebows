"""First visits to the sections (videos, full access, games), for «📈 Воронка → Куда зашли».

ADDS ONLY. One table, `section_visits`, one row per user and section. Nothing is rewritten. The
downgrade drops the table, so it loses the visits: roll back the code, not the migration.
"""

from alembic import op
import sqlalchemy as sa

revision = "u6sectionvisits"
down_revision = "u6welcome"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if "section_visits" in sa.inspect(op.get_bind()).get_table_names():
        return
    op.create_table(
        "section_visits",
        sa.Column("user_id", sa.BigInteger(), primary_key=True),
        sa.Column("section", sa.String(16), primary_key=True),
        sa.Column("first_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )


def downgrade() -> None:
    if "section_visits" in sa.inspect(op.get_bind()).get_table_names():
        op.drop_table("section_visits")

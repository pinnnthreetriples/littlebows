"""A sign-in code of the web version works for a day (services/web_access.py).

ADDS one nullable column to `web_access`: `code_at`, when the current code was given. Rows already
there get NULL, and a code without its time no longer signs in: its owner takes a new one in the
bot («🌐 Веб-версия» › «🔑 Код для входа»). No data is changed or dropped.

The downgrade drops the column.
"""

from alembic import op
import sqlalchemy as sa

revision = "x4codetime"
down_revision = "x3pingmessage"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("web_access") as batch:
        batch.add_column(sa.Column("code_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("web_access") as batch:
        batch.drop_column("code_at")

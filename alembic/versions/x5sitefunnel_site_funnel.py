"""«🌐 Сайт» of the statistics: what the web version records for its funnel.

ADDS the table `site_opens` (a shop day and how many browsers opened the site that day: a number,
no addresses), the nullable column `web_guests.merged_at` (when a guest moved to Telegram) and the
column `game_plays.site` (the play was made on the site), 0 for every play already there. No data
is changed or dropped: the guests moved before have no time, and the screen counts them by the day
they came.

The downgrade drops the table and the two columns.
"""

from alembic import op
import sqlalchemy as sa

revision = "x5sitefunnel"
down_revision = "x4codetime"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "site_opens",
        sa.Column("day", sa.String(length=10), nullable=False),
        sa.Column("visitors", sa.Integer(), server_default="0", nullable=False),
        sa.PrimaryKeyConstraint("day"),
    )
    with op.batch_alter_table("web_guests") as batch:
        batch.add_column(sa.Column("merged_at", sa.DateTime(), nullable=True))
    with op.batch_alter_table("game_plays") as batch:
        batch.add_column(sa.Column("site", sa.Boolean(), server_default="0", nullable=False))


def downgrade() -> None:
    with op.batch_alter_table("game_plays") as batch:
        batch.drop_column("site")
    with op.batch_alter_table("web_guests") as batch:
        batch.drop_column("merged_at")
    op.drop_table("site_opens")

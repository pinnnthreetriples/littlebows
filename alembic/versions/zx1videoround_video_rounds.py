"""Keep each viewer's main archive draws in rounds."""

import sqlalchemy as sa
from alembic import op

revision = "zx1videoround"
down_revision = "zx1playicon"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "video_issues", sa.Column("round_number", sa.Integer(), nullable=False, server_default="1")
    )


def downgrade() -> None:
    op.drop_column("video_issues", "round_number")

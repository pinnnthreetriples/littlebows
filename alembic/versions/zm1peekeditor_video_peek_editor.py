"""Manual video preview cuts in the Mini App editor (`video_peeks` columns).

Adds `manual`, `clips`, `blur` and `frames` to `video_peeks` so the owner can pick custom
segments (up to 12 s) and blur strength without the background queue overwriting them.
Existing rows stay untouched (`manual = 0`, nullable metadata).
"""

import sqlalchemy as sa
from alembic import op

revision = "zm1peekeditor"
down_revision = "zl1payoutheld"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("video_peeks") as batch:
        batch.add_column(
            sa.Column("manual", sa.Boolean(), nullable=False, server_default=sa.text("0"))
        )
        batch.add_column(sa.Column("clips", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("blur", sa.Float(), nullable=True))
        batch.add_column(sa.Column("frames", sa.Integer(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("video_peeks") as batch:
        batch.drop_column("frames")
        batch.drop_column("blur")
        batch.drop_column("clips")
        batch.drop_column("manual")

"""Pictures the bot draws, uploaded once (services/cards, services/uploads.py).

ADDS the table `drawn_files`: the Telegram file id of each drawn picture under its key, so a
picture uploaded before a restart is sent by its id after it. Nothing else changes; the
downgrade drops the table (the pictures are uploaded again when next shown).
"""

from alembic import op
import sqlalchemy as sa

revision = "v3drawnfiles"
down_revision = "w1wheeldiscount"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "drawn_files",
        sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("file_id", sa.String(256), nullable=False),
        sa.Column("made_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("drawn_files")

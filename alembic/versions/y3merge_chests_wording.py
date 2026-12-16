"""Join the newbie's chests and the game wording migrations without changing schema or data.

Revision ID: y3merge
Revises: y1newbiechests, y2wording
"""

revision = "y3merge"
down_revision = ("y1newbiechests", "y2wording")
branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

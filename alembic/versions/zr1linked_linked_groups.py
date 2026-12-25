"""Groups of linked accounts told to the admins (services/games/linked.py).

ADDS the tables `linked_groups` and `linked_members`. No data is changed or dropped. The downgrade
drops both.
"""

import sqlalchemy as sa
from alembic import op

revision = "zr1linked"
down_revision = "zq1giftstarsout"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "linked_groups",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("ip_hash", sa.String(length=32), nullable=False),
        sa.Column("ua_hash", sa.String(length=32), nullable=False),
        sa.Column("verdict", sa.String(length=16), server_default="", nullable=False),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False
        ),
    )
    op.create_index("ix_linked_groups_pair", "linked_groups", ["ip_hash", "ua_hash"])
    op.create_table(
        "linked_members",
        sa.Column("group_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.ForeignKeyConstraint(["group_id"], ["linked_groups.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("group_id", "user_id"),
    )
    op.create_index("ix_linked_members_user_id", "linked_members", ["user_id"])


def downgrade() -> None:
    op.drop_table("linked_members")
    op.drop_table("linked_groups")

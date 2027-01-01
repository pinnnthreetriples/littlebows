"""Add immutable staff_payout_policies table for frozen per-payout deduction decisions."""

import sqlalchemy as sa
from alembic import op

revision = "zz3staffpolicies"
down_revision = "zz2staffaudit3"
branch_labels = None
depends_on = None

NEVER_DELETED = (
    "CREATE TRIGGER staff_payout_policies_never_deleted BEFORE DELETE ON staff_payout_policies"
    " BEGIN SELECT RAISE(ABORT, 'staff_payout_policies are never deleted'); END"
)
IMMUTABLE = (
    "CREATE TRIGGER staff_payout_policies_immutable BEFORE UPDATE ON staff_payout_policies BEGIN"
    " SELECT RAISE(ABORT, 'staff_payout_policies are immutable'); END"
)


def upgrade() -> None:
    op.create_table(
        "staff_payout_policies",
        sa.Column("payout_id", sa.Integer(), nullable=False),
        sa.Column("staff_id", sa.Integer(), nullable=False),
        sa.Column("deduct", sa.Boolean(), nullable=False),
        sa.Column("stars_rate_micros", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["staff_id"], ["staff_members.id"]),
        sa.PrimaryKeyConstraint("payout_id", "staff_id"),
    )
    op.create_index(
        "ix_staff_payout_policies_payout",
        "staff_payout_policies",
        ["payout_id"],
        if_not_exists=True,
    )
    op.execute(NEVER_DELETED)
    op.execute(IMMUTABLE)


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS staff_payout_policies_immutable")
    op.execute("DROP TRIGGER IF EXISTS staff_payout_policies_never_deleted")
    op.drop_index("ix_staff_payout_policies_payout", table_name="staff_payout_policies")
    op.drop_table("staff_payout_policies")

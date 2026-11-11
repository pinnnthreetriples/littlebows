"""Isolated starter videos and frozen per-buyer sequences. Existing history is preserved."""

from alembic import op
import sqlalchemy as sa

revision = "s3videostarter"
down_revision = "s2supportscreen"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_orders_user_id", "orders", ["user_id"])
    op.add_column(
        "video_links", sa.Column("starter_only", sa.Boolean(), nullable=False, server_default="0")
    )
    op.create_table(
        "video_starter_slots",
        sa.Column("position", sa.Integer(), primary_key=True),
        sa.Column("link_id", sa.Integer(), sa.ForeignKey("video_links.id"), nullable=False),
    )
    op.create_index("ix_video_starter_slots_link_id", "video_starter_slots", ["link_id"])
    op.create_table(
        "video_starter_plans",
        sa.Column("user_id", sa.BigInteger(), sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("next_position", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("target_count", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_table(
        "video_starter_items",
        sa.Column(
            "user_id",
            sa.BigInteger(),
            sa.ForeignKey("video_starter_plans.user_id"),
            primary_key=True,
        ),
        sa.Column("position", sa.Integer(), primary_key=True),
        sa.Column("link_id", sa.Integer(), sa.ForeignKey("video_links.id"), nullable=False),
    )
    op.create_index("ix_video_starter_items_link_id", "video_starter_items", ["link_id"])

    op.execute(
        sa.text(
            "INSERT INTO video_starter_plans (user_id,next_position,target_count) "
            "SELECT DISTINCT invoices.user_id,0,0 FROM invoices JOIN users ON users.id=invoices.user_id "
            "WHERE kind='video' AND "
            "(paid_at IS NOT NULL OR status IN ('paid','delivering','delivered')) "
            "UNION SELECT DISTINCT video_issues.user_id,0,0 FROM video_issues "
            "JOIN users ON users.id=video_issues.user_id "
            "UNION SELECT DISTINCT orders.user_id,0,0 FROM orders JOIN users ON users.id=orders.user_id "
            "WHERE orders.source IN ('video','game','gift')"
        )
    )


def downgrade() -> None:
    if op.get_bind().scalar(
        sa.text(
            "SELECT EXISTS(SELECT 1 FROM video_starter_items) OR "
            "EXISTS(SELECT 1 FROM video_starter_plans WHERE target_count > 0)"
        )
    ):
        raise RuntimeError("Cannot remove frozen buyer sequences; roll forward instead")
    op.drop_table("video_starter_items")
    op.drop_table("video_starter_plans")
    op.drop_table("video_starter_slots")
    op.drop_column("video_links", "starter_only")
    op.drop_index("ix_orders_user_id", table_name="orders")

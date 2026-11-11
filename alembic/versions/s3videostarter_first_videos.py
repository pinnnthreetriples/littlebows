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


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT count(*) FROM video_starter_plans")):
        raise RuntimeError("Cannot remove frozen buyer sequences; roll forward instead")
    op.drop_table("video_starter_items")
    op.drop_table("video_starter_plans")
    op.drop_table("video_starter_slots")
    op.drop_column("video_links", "starter_only")
    op.drop_index("ix_orders_user_id", table_name="orders")

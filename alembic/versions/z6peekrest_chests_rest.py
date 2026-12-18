"""«Забрать оба» of the three chests (services/games/chest_rest.py).

ADDS ONLY: the nullable columns `newbie_chests.rest_order_id` and `newbie_chests.rest` (with an
index), empty for every chest that exists. Nothing that exists is changed. The downgrade drops them.
"""

from alembic import op
import sqlalchemy as sa

revision = "z6peekrest"
down_revision = "z5videopeek"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("newbie_chests") as batch:
        batch.add_column(sa.Column("rest_order_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("rest", sa.String(length=8), nullable=True))
        batch.create_foreign_key(
            "fk_newbie_chests_rest_order_id_orders",
            "orders",
            ["rest_order_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch.create_index("ix_newbie_chests_rest", ["rest"])


def downgrade() -> None:
    with op.batch_alter_table("newbie_chests") as batch:
        batch.drop_index("ix_newbie_chests_rest")
        batch.drop_constraint("fk_newbie_chests_rest_order_id_orders", type_="foreignkey")
        batch.drop_column("rest")
        batch.drop_column("rest_order_id")

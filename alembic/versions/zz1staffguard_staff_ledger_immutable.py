"""Add immutability trigger on staff_ledger financial columns and lookup indexes."""

from alembic import op

revision = "zz1staffguard"
down_revision = "zy1stafflinks"
branch_labels = None
depends_on = None

IMMUTABLE_TRIGGER = (
    "CREATE TRIGGER staff_ledger_immutable BEFORE UPDATE OF "
    "staff_id, link_id, buyer_id, event_type, idempotency_key, invoice_id, payout_id, "
    "parent_entry_id, goods_kind, method, gross_stars, gross_cents, fee_bps, rate_bps, "
    "stars_rate_micros, net_usd_micros, commission_usd_micros ON staff_ledger BEGIN"
    " SELECT RAISE(ABORT, 'staff_ledger financial columns are immutable'); END"
)


def upgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS staff_ledger_immutable")
    op.execute(IMMUTABLE_TRIGGER)
    op.create_index(
        "ix_staff_ledger_parent", "staff_ledger", ["parent_entry_id"], if_not_exists=True
    )
    op.create_index(
        "ix_web_guests_merged_into", "web_guests", ["merged_into"], if_not_exists=True
    )


def downgrade() -> None:
    op.drop_index("ix_web_guests_merged_into", table_name="web_guests")
    op.drop_index("ix_staff_ledger_parent", table_name="staff_ledger")
    op.execute("DROP TRIGGER IF EXISTS staff_ledger_immutable")

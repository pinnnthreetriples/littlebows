"""Protect staff_ledger hold_until/created_at/review transitions and add link_clicks.dedup_key."""

import sqlalchemy as sa
from alembic import op

revision = "zz2staffaudit3"
down_revision = "zz1staffguard"
branch_labels = None
depends_on = None

OLD_IMMUTABLE = (
    "CREATE TRIGGER staff_ledger_immutable BEFORE UPDATE OF "
    "staff_id, link_id, buyer_id, event_type, idempotency_key, invoice_id, payout_id, "
    "parent_entry_id, goods_kind, method, gross_stars, gross_cents, fee_bps, rate_bps, "
    "stars_rate_micros, net_usd_micros, commission_usd_micros ON staff_ledger BEGIN"
    " SELECT RAISE(ABORT, 'staff_ledger financial columns are immutable'); END"
)
NEW_IMMUTABLE = (
    "CREATE TRIGGER staff_ledger_immutable BEFORE UPDATE OF "
    "staff_id, link_id, buyer_id, event_type, idempotency_key, invoice_id, payout_id, "
    "parent_entry_id, goods_kind, method, gross_stars, gross_cents, fee_bps, rate_bps, "
    "stars_rate_micros, net_usd_micros, commission_usd_micros, hold_until, note, created_at"
    " ON staff_ledger BEGIN"
    " SELECT RAISE(ABORT, 'staff_ledger financial columns are immutable'); END"
)
REVIEW_GUARD = (
    "CREATE TRIGGER staff_ledger_review_guard BEFORE UPDATE OF review_flag, review_state"
    " ON staff_ledger BEGIN"
    " SELECT RAISE(ABORT, 'invalid staff_ledger review transition') WHERE NOT ("
    "(OLD.review_flag = '' AND NEW.review_flag != '' AND OLD.review_state = ''"
    " AND NEW.review_state = '' AND OLD.event_type = 'sale')"
    " OR (OLD.review_flag != '' AND NEW.review_flag = OLD.review_flag"
    " AND OLD.review_state = '' AND NEW.review_state IN ('approved', 'rejected'))"
    "); END"
)


def upgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS staff_ledger_immutable")
    op.execute("DROP TRIGGER IF EXISTS staff_ledger_review_guard")
    op.execute(NEW_IMMUTABLE)
    op.execute(REVIEW_GUARD)
    op.add_column("link_clicks", sa.Column("dedup_key", sa.String(length=96), nullable=True))
    op.create_index(
        "ix_link_clicks_dedup_key",
        "link_clicks",
        ["dedup_key"],
        unique=True,
        if_not_exists=True,
    )


def downgrade() -> None:
    op.drop_index("ix_link_clicks_dedup_key", table_name="link_clicks")
    op.drop_column("link_clicks", "dedup_key")
    op.execute("DROP TRIGGER IF EXISTS staff_ledger_review_guard")
    op.execute("DROP TRIGGER IF EXISTS staff_ledger_immutable")
    op.execute(OLD_IMMUTABLE)

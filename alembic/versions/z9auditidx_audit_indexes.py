"""Adds non-unique indexes identified in the 2026-12 audit for hot queries.

ADDS ONLY:
- game_plays(user_id, day) — keeps existing uq_game_plays_free_day untouched
- users(withdraw_started_at)
- stars_payments(status)
- payouts(status, id)
- invoices(status, method)
"""

from alembic import op

revision = "z9auditidx"
down_revision = "z9starsout"
branch_labels = None
depends_on = None

INDEXES = (
    ("ix_game_plays_user_day", "game_plays", ["user_id", "day"]),
    ("ix_users_withdraw_started_at", "users", ["withdraw_started_at"]),
    ("ix_stars_payments_status", "stars_payments", ["status"]),
    ("ix_payouts_status_id", "payouts", ["status", "id"]),
    ("ix_invoices_status_method", "invoices", ["status", "method"]),
)


def upgrade() -> None:
    for name, table, columns in INDEXES:
        op.create_index(name, table, columns, unique=False)


def downgrade() -> None:
    for name, table, _columns in reversed(INDEXES):
        op.drop_index(name, table_name=table)

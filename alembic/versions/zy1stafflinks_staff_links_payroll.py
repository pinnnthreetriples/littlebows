"""Add staff referral links, user attributions, click logs, and payroll ledger."""

import sqlalchemy as sa
from alembic import op

revision = "zy1stafflinks"
down_revision = "zx1videoround"
branch_labels = None
depends_on = None

TRIGGER = (
    "CREATE TRIGGER staff_ledger_never_deleted BEFORE DELETE ON staff_ledger BEGIN"
    " SELECT RAISE(ABORT, 'staff_ledger are never deleted'); END"
)
IMMUTABLE_TRIGGER = (
    "CREATE TRIGGER staff_ledger_immutable BEFORE UPDATE OF "
    "staff_id, link_id, buyer_id, event_type, idempotency_key, invoice_id, payout_id, "
    "parent_entry_id, goods_kind, method, gross_stars, gross_cents, fee_bps, rate_bps, "
    "stars_rate_micros, net_usd_micros, commission_usd_micros ON staff_ledger BEGIN"
    " SELECT RAISE(ABORT, 'staff_ledger financial columns are immutable'); END"
)


def _create_staff_tables() -> None:
    op.create_table(
        "staff_members",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(length=64), nullable=False),
        sa.Column("telegram_id", sa.BigInteger(), nullable=True),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="active"),
        sa.Column("rate_shop_bps", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("rate_games_bps", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("stars_hold_days", sa.Integer(), nullable=False, server_default="22"),
        sa.Column("crypto_hold_hours", sa.Integer(), nullable=False, server_default="24"),
        sa.Column("deduct_payouts", sa.Boolean(), nullable=False, server_default="1"),
        sa.Column("window_days", sa.Integer(), nullable=True),
        sa.Column("payout_version", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_staff_members_telegram_id", "staff_members", ["telegram_id"], unique=True)
    op.create_table(
        "staff_links",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "staff_id",
            sa.Integer(),
            sa.ForeignKey("staff_members.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("title", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("active", sa.Boolean(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_staff_links_staff_id", "staff_links", ["staff_id"])
    op.create_index("ix_staff_links_code", "staff_links", ["code"], unique=True)


def _create_tracking_tables() -> None:
    op.create_table(
        "user_attributions",
        sa.Column(
            "user_id",
            sa.BigInteger(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("staff_id", sa.Integer(), sa.ForeignKey("staff_members.id"), nullable=False),
        sa.Column("link_id", sa.Integer(), sa.ForeignKey("staff_links.id"), nullable=False),
        sa.Column("channel", sa.String(length=8), nullable=False, server_default="bot"),
        sa.Column("attributed_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_user_attributions_staff_at", "user_attributions", ["staff_id", "attributed_at"])
    op.create_index("ix_user_attributions_link_at", "user_attributions", ["link_id", "attributed_at"])
    op.create_table(
        "link_clicks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "link_id",
            sa.Integer(),
            sa.ForeignKey("staff_links.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("channel", sa.String(length=8), nullable=False),
        sa.Column("kind", sa.String(length=12), nullable=False),
        sa.Column("visitor_hash", sa.String(length=32), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_link_clicks_link_id", "link_clicks", ["link_id"])
    op.create_index("ix_link_clicks_link_at", "link_clicks", ["link_id", "created_at"])


def _create_ledger_table() -> None:
    op.create_table(
        "staff_ledger",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("staff_id", sa.Integer(), sa.ForeignKey("staff_members.id"), nullable=False),
        sa.Column("link_id", sa.Integer(), sa.ForeignKey("staff_links.id"), nullable=True),
        sa.Column("buyer_id", sa.BigInteger(), nullable=True),
        sa.Column("event_type", sa.String(length=16), nullable=False),
        sa.Column("idempotency_key", sa.String(length=64), nullable=False, unique=True),
        sa.Column("invoice_id", sa.Integer(), nullable=True),
        sa.Column("payout_id", sa.Integer(), nullable=True),
        sa.Column("parent_entry_id", sa.Integer(), sa.ForeignKey("staff_ledger.id"), nullable=True),
        sa.Column("goods_kind", sa.String(length=16), nullable=False, server_default=""),
        sa.Column("method", sa.String(length=16), nullable=False, server_default=""),
        sa.Column("gross_stars", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("gross_cents", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("fee_bps", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("rate_bps", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("stars_rate_micros", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("net_usd_micros", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("commission_usd_micros", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("hold_until", sa.DateTime(), nullable=True),
        sa.Column("review_flag", sa.String(length=24), nullable=False, server_default=""),
        sa.Column("review_state", sa.String(length=12), nullable=False, server_default=""),
        sa.Column("note", sa.String(length=160), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_staff_ledger_staff_id", "staff_ledger", ["staff_id"])
    op.create_index("ix_staff_ledger_invoice_id", "staff_ledger", ["invoice_id"])
    op.create_index("ix_staff_ledger_payout_id", "staff_ledger", ["payout_id"])
    op.create_index("ix_staff_ledger_staff_created", "staff_ledger", ["staff_id", "created_at"])
    op.create_index("ix_staff_ledger_staff_hold", "staff_ledger", ["staff_id", "hold_until"])
    op.create_index("ix_staff_ledger_buyer_kind", "staff_ledger", ["buyer_id", "event_type"])
    op.execute(TRIGGER)
    op.execute(IMMUTABLE_TRIGGER)


def upgrade() -> None:
    _create_staff_tables()
    _create_tracking_tables()
    _create_ledger_table()


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS staff_ledger_immutable")
    op.execute("DROP TRIGGER IF EXISTS staff_ledger_never_deleted")
    op.drop_table("staff_ledger")
    op.drop_table("link_clicks")
    op.drop_table("user_attributions")
    op.drop_table("staff_links")
    op.drop_table("staff_members")

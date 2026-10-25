"""stars payments ledger and one top-up per stars charge

Every Telegram Stars payment is saved in «stars_payments» (unique charge id) before it is
credited, and «topups.stars_charge_id» gets a unique index so one payment can never be credited
by two rows. Stars top-ups already credited are copied in as "credited", so a late redelivery of
an old payment adds nothing. Duplicated charge ids cannot come from the old code (it stored the
id only on the one row it credited); if any exist, the later rows get a «#dup<id>» suffix rather
than blocking the start-up. Every step checks what is already there, so a re-run is harmless.

Revision ID: f3b8d21c6a94
Revises: a4f19c7e2b60
Create Date: 2026-10-25 23:00:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "f3b8d21c6a94"
down_revision: Union[str, Sequence[str], None] = "a4f19c7e2b60"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLE = "stars_payments"
INDEX = "ix_topups_stars_charge_id"


def _create_table() -> None:
    op.create_table(
        TABLE,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("charge_id", sa.String(length=255), nullable=False),
        sa.Column("payer_id", sa.BigInteger(), nullable=True),
        sa.Column("payload", sa.String(length=255), nullable=False),
        sa.Column("currency", sa.String(length=8), nullable=False),
        sa.Column("total_amount", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("topup_id", sa.Integer(), nullable=True),
        sa.Column(
            "received_at",
            sa.DateTime(),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["topup_id"], ["topups.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("charge_id"),
    )


def _dedupe_charge_ids(bind: sa.engine.Connection) -> None:
    bind.execute(
        sa.text(
            "UPDATE topups SET stars_charge_id = stars_charge_id || '#dup' || id "
            "WHERE stars_charge_id IS NOT NULL AND id > ("
            "  SELECT MIN(t.id) FROM topups t WHERE t.stars_charge_id = topups.stars_charge_id)"
        )
    )


def _backfill(bind: sa.engine.Connection) -> None:
    bind.execute(
        sa.text(
            f"INSERT INTO {TABLE} "
            "(charge_id, payer_id, payload, currency, total_amount, status, topup_id, received_at) "
            "SELECT t.stars_charge_id, t.user_id, 'topup-' || t.id, 'XTR', COALESCE(t.stars, 0), "
            "'credited', t.id, t.created_at FROM topups t "
            "WHERE t.stars_charge_id IS NOT NULL AND NOT EXISTS "
            f"(SELECT 1 FROM {TABLE} s WHERE s.charge_id = t.stars_charge_id)"
        )
    )


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table(TABLE):
        _create_table()
    if INDEX not in {index["name"] for index in inspector.get_indexes("topups")}:
        _dedupe_charge_ids(bind)
        op.create_index(INDEX, "topups", ["stars_charge_id"], unique=True)
    _backfill(bind)


def downgrade() -> None:
    """Drops the index and the table; the credited top-ups themselves stay as they are."""
    inspector = sa.inspect(op.get_bind())
    if INDEX in {index["name"] for index in inspector.get_indexes("topups")}:
        op.drop_index(INDEX, table_name="topups")
    if inspector.has_table(TABLE):
        op.drop_table(TABLE)

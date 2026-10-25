"""money in us cents

Prices, balances, orders and top-ups move from roubles to US cents. Existing rouble
amounts are converted at a fixed RUB_PER_USD; check product prices after upgrading.

Revision ID: 9e1b4a35c5ca
Revises: 149aa19375aa
Create Date: 2026-10-25 02:16:36.072879

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '9e1b4a35c5ca'
down_revision: Union[str, Sequence[str], None] = '149aa19375aa'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

RUB_PER_USD = 80
RENAMES = {
    "products": (("price_rub", "price_cents"),),
    "users": (("balance_rub", "balance_cents"), ("ref_earned_rub", "ref_earned_cents")),
    "orders": (
        ("price_rub", "price_cents"),
        ("discount_rub", "discount_cents"),
        ("total_rub", "total_cents"),
    ),
    "topups": (("amount_rub", "amount_cents"),),
}
OLD_SETTINGS = ("topup_min_rub", "topup_amounts", "usd_markup_percent")


def _convert(table: str, columns: tuple[tuple[str, str], ...], factor: str) -> None:
    sets = ", ".join(f"{new} = CAST(ROUND({new} {factor}) AS INTEGER)" for _, new in columns)
    op.execute(f"UPDATE {table} SET {sets}")


def upgrade() -> None:
    """Upgrade schema."""
    for table, columns in RENAMES.items():
        with op.batch_alter_table(table) as batch:
            for old, new in columns:
                batch.alter_column(old, new_column_name=new)
        _convert(table, columns, f"* 100.0 / {RUB_PER_USD}")
    with op.batch_alter_table("topups") as batch:
        batch.drop_column("amount_usd")
    op.execute(
        f"UPDATE promo_codes SET value = MAX(1, CAST(ROUND(value * 1.0 / {RUB_PER_USD}) AS INTEGER)) "
        "WHERE kind = 'fixed'"
    )
    keys = ", ".join(f"'{key}'" for key in OLD_SETTINGS)
    op.execute(f"DELETE FROM settings WHERE key IN ({keys})")


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table("topups") as batch:
        batch.add_column(sa.Column("amount_usd", sa.Float(), nullable=True))
    op.execute(
        f"UPDATE promo_codes SET value = value * {RUB_PER_USD} WHERE kind = 'fixed'"
    )
    for table, columns in RENAMES.items():
        _convert(table, columns, f"* {RUB_PER_USD} / 100.0")
        with op.batch_alter_table(table) as batch:
            for old, new in columns:
                batch.alter_column(new, new_column_name=old)

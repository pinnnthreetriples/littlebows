"""Record balances at withdrawal and the time of a chargeback, without rewriting old rows."""

import sqlalchemy as sa
from alembic import op

revision = "zv1finance"
down_revision = "zu1payaccount"
branch_labels = None
depends_on = None

FIELDS = ("stars_left", "tries_left", "deposited", "try_move_id")


FUND_SQL = (
    """INSERT INTO reel_fund (id, spent, won)
    SELECT 1, coalesce(sum(cost + returned), 0),
           coalesce(sum(amount) FILTER (WHERE kind = 'stars'), 0)
    FROM reel_spins WHERE source = 'bought' AND admin IS 0""",
    """CREATE TRIGGER fund_add AFTER INSERT ON reel_spins
    WHEN NEW.source = 'bought' AND NEW.admin = 0 BEGIN
      UPDATE reel_fund SET spent = spent + NEW.cost + NEW.returned,
        won = won + CASE WHEN NEW.kind = 'stars' THEN NEW.amount ELSE 0 END;
    END""",
    """CREATE TRIGGER fund_remove AFTER DELETE ON reel_spins
    WHEN OLD.source = 'bought' AND OLD.admin = 0 BEGIN
      UPDATE reel_fund SET spent = spent - OLD.cost - OLD.returned,
        won = won - CASE WHEN OLD.kind = 'stars' THEN OLD.amount ELSE 0 END;
    END""",
    """CREATE TRIGGER fund_change AFTER UPDATE OF source, admin, cost, returned, kind, amount ON reel_spins
    BEGIN
      UPDATE reel_fund SET spent = spent - OLD.cost - OLD.returned,
        won = won - CASE WHEN OLD.kind = 'stars' THEN OLD.amount ELSE 0 END
        WHERE OLD.source = 'bought' AND OLD.admin = 0;
      UPDATE reel_fund SET spent = spent + NEW.cost + NEW.returned,
        won = won + CASE WHEN NEW.kind = 'stars' THEN NEW.amount ELSE 0 END
        WHERE NEW.source = 'bought' AND NEW.admin = 0;
    END""",
)


def upgrade() -> None:
    op.create_table(
        "reel_fund",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("spent", sa.Integer(), nullable=False),
        sa.Column("won", sa.Integer(), nullable=False),
    )
    for statement in FUND_SQL:
        op.execute(statement)
    op.create_index("ix_users_stars_out", "users", ["game_stars_out", "id"])
    for name in FIELDS:
        op.add_column("payouts", sa.Column(name, sa.Integer(), nullable=True))
    op.add_column(
        "stars_payments", sa.Column("refunded_at", sa.DateTime(), nullable=True)
    )
    op.create_index(
        "ix_topups",
        "star_moves",
        ["user_id", "ref", "amount"],
        sqlite_where=sa.text("kind = 'topup'"),
    )


def downgrade() -> None:
    for name in ("fund_add", "fund_remove", "fund_change"):
        op.execute(f"DROP TRIGGER {name}")
    op.drop_table("reel_fund")
    op.drop_index("ix_users_stars_out", table_name="users")
    op.drop_index("ix_topups", table_name="star_moves")
    op.drop_column("stars_payments", "refunded_at")
    for name in reversed(FIELDS):
        op.drop_column("payouts", name)

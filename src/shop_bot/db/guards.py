"""What the database itself refuses, whatever the code does: a balance below zero, and the loss of a
row that says what a person paid, won or was paid out.

Triggers, not CHECK or RESTRICT: those need a rebuild of `users`. SQLite fires the triggers of a
deletion for `ON DELETE CASCADE` too, so a person who has such a row cannot be deleted; it does not
fire them for a row that `INSERT OR REPLACE` replaces. Balance guards name only their own table. The reporting triggers
refer to reel_fund and must be dropped before rebuilding it.

A migrated database gets them from alembic/versions/zh1moneyguards (`try_key_moves`: from
zn1trykeymoves), which keep their own copies: change them here together with a new migration.
`batch_alter_table` rebuilds a table without its triggers: such a migration creates them again at
its end (tests/unit/test_money_guards.py compares the two)."""

from sqlalchemy import DDL, MetaData, event

BALANCES = ("game_tries", "bonus_tries", "game_keys", "game_stars", "game_stars_out")
NEVER_DELETED = (
    "orders",
    "invoices",
    "stars_payments",
    "payouts",
    "star_moves",
    "tariff_purchases",
    "try_key_moves",
    "staff_ledger",
    "staff_payout_policies",
)
STAFF_LEDGER_IMMUTABLE = (
    "staff_id",
    "link_id",
    "buyer_id",
    "event_type",
    "idempotency_key",
    "invoice_id",
    "payout_id",
    "parent_entry_id",
    "goods_kind",
    "method",
    "gross_stars",
    "gross_cents",
    "fee_bps",
    "rate_bps",
    "stars_rate_micros",
    "net_usd_micros",
    "commission_usd_micros",
    "hold_until",
    "note",
    "created_at",
)
STAFF_LEDGER_REVIEW_GUARD = (
    "CREATE TRIGGER staff_ledger_review_guard BEFORE UPDATE OF review_flag, review_state"
    " ON staff_ledger BEGIN"
    " SELECT RAISE(ABORT, 'invalid staff_ledger review transition') WHERE NOT ("
    "(OLD.review_flag = '' AND NEW.review_flag != '' AND OLD.review_state = ''"
    " AND NEW.review_state = '' AND OLD.event_type = 'sale')"
    " OR (OLD.review_flag != '' AND NEW.review_flag = OLD.review_flag"
    " AND OLD.review_state = '' AND NEW.review_state IN ('approved', 'rejected'))"
    "); END"
)
STAFF_PAYOUT_POLICY_IMMUTABLE = (
    "CREATE TRIGGER staff_payout_policies_immutable BEFORE UPDATE ON staff_payout_policies BEGIN"
    " SELECT RAISE(ABORT, 'staff_payout_policies are immutable'); END"
)
_WRITES = {"insert": "INSERT", "update": f"UPDATE OF {', '.join(BALANCES)}"}
_BELOW_ZERO = " OR ".join(f"NEW.{column} < 0" for column in BALANCES)


def _triggers() -> list[tuple[str, str]]:
    """(table, the SQL of its trigger)."""
    balances = [
        (
            "users",
            f"CREATE TRIGGER users_balance_{name} BEFORE {write} ON users BEGIN"
            f" SELECT RAISE(ABORT, 'a balance below zero') WHERE {_BELOW_ZERO};"
            " SELECT RAISE(ABORT, 'more stars to take out than stars')"
            " WHERE NEW.game_stars_out > NEW.game_stars; END",
        )
        for name, write in _WRITES.items()
    ]
    money = [
        (
            table,
            f"CREATE TRIGGER {table}_never_deleted BEFORE DELETE ON {table} BEGIN"
            f" SELECT RAISE(ABORT, '{table} are never deleted'); END",
        )
        for table in NEVER_DELETED
    ]
    immutable = [
        (
            "staff_ledger",
            f"CREATE TRIGGER staff_ledger_immutable BEFORE UPDATE OF {', '.join(STAFF_LEDGER_IMMUTABLE)}"
            " ON staff_ledger BEGIN"
            " SELECT RAISE(ABORT, 'staff_ledger financial columns are immutable'); END",
        ),
        ("staff_ledger", STAFF_LEDGER_REVIEW_GUARD),
        ("staff_payout_policies", STAFF_PAYOUT_POLICY_IMMUTABLE),
    ]
    return balances + money + immutable


# Keep the reporting triggers in sync with zv1finance. Install after both tables exist.
FUND_SQL = (
    """INSERT OR IGNORE INTO reel_fund (id, spent, won)
    SELECT 1, coalesce(sum(cost + returned), 0),
           coalesce(sum(amount) FILTER (WHERE kind = 'stars'), 0)
    FROM reel_spins WHERE source = 'bought' AND admin IS 0""",
    """CREATE TRIGGER IF NOT EXISTS fund_add AFTER INSERT ON reel_spins
    WHEN NEW.source = 'bought' AND NEW.admin = 0 BEGIN
      UPDATE reel_fund SET spent = spent + NEW.cost + NEW.returned,
        won = won + CASE WHEN NEW.kind = 'stars' THEN NEW.amount ELSE 0 END;
    END""",
    """CREATE TRIGGER IF NOT EXISTS fund_remove AFTER DELETE ON reel_spins
    WHEN OLD.source = 'bought' AND OLD.admin = 0 BEGIN
      UPDATE reel_fund SET spent = spent - OLD.cost - OLD.returned,
        won = won - CASE WHEN OLD.kind = 'stars' THEN OLD.amount ELSE 0 END;
    END""",
    """CREATE TRIGGER IF NOT EXISTS fund_change AFTER UPDATE OF source, admin, cost, returned, kind, amount ON reel_spins
    BEGIN
      UPDATE reel_fund SET spent = spent - OLD.cost - OLD.returned,
        won = won - CASE WHEN OLD.kind = 'stars' THEN OLD.amount ELSE 0 END
        WHERE OLD.source = 'bought' AND OLD.admin = 0;
      UPDATE reel_fund SET spent = spent + NEW.cost + NEW.returned,
        won = won + CASE WHEN NEW.kind = 'stars' THEN NEW.amount ELSE 0 END
        WHERE NEW.source = 'bought' AND NEW.admin = 0;
    END""",
)


def attach(metadata: MetaData) -> None:
    """`create_all` makes the triggers with their tables: the tests' databases have them too."""
    for table, sql in _triggers():
        event.listen(metadata.tables[table], "after_create", DDL(sql))
    for statement in FUND_SQL:
        event.listen(metadata, "after_create", DDL(statement))

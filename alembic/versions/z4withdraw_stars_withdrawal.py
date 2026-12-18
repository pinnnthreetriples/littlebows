"""The withdrawal of game stars: the player's window, the payouts and the day-21 message.

ADDS ONLY: the columns `users.withdraw_started_at` (nullable), `users.withdraw_seen` and
`users.withdraw_notified` (0 for everybody: nobody has a window before their first entry into the
secret room after this), the table `payouts`, and the screen «withdraw_ready» with its button when
the database is seeded and has it not (a screen that exists is never overwritten; an unseeded base
gets it from the start-up seed). Nothing that exists is changed. The downgrade drops them.
"""

from alembic import op
import sqlalchemy as sa

revision = "z4withdraw"
down_revision = "z3luckprofile"
branch_labels = None
depends_on = None

KEY = "withdraw_ready"
# Frozen copy of services/seed_wallet.py: (title, text, (label, action, style)).
SCREEN = (
    "Вывод звёзд: время пришло",
    "✅ Звёзды можно вывести",
    ("💸 Вывести", "sys:stars_withdraw", "primary"),
)


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("withdraw_started_at", sa.DateTime(), nullable=True))
        batch.add_column(
            sa.Column("withdraw_seen", sa.Boolean(), server_default="0", nullable=False)
        )
        batch.add_column(
            sa.Column("withdraw_notified", sa.Boolean(), server_default="0", nullable=False)
        )
    op.create_table(
        "payouts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=8), server_default="new", nullable=False),
        sa.Column("request_id", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column("sent_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("request_id"),
    )
    bind = op.get_bind()
    if _screen_id(bind, "main") is None or _screen_id(bind, KEY) is not None:
        return  # not seeded yet (the start-up seed makes the screen), or the owner's own
    title, text, (label, action, style) = SCREEN
    bind.execute(
        sa.text(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES (:key, :title, :text, '[]', '{}')"
        ),
        {"key": KEY, "title": title, "text": text},
    )
    bind.execute(
        sa.text(
            "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
            "icon_emoji_id, visible) VALUES (:s, 0, 0, :text, '{}', :a, :style, NULL, 1)"
        ),
        {"s": _screen_id(bind, KEY), "text": label, "a": action, "style": style},
    )


def downgrade() -> None:
    bind = op.get_bind()
    ids = f"SELECT id FROM screens WHERE \"key\" = '{KEY}'"
    bind.execute(sa.text(f"DELETE FROM buttons WHERE screen_id IN ({ids})"))
    bind.execute(sa.text(f"DELETE FROM screen_versions WHERE screen_id IN ({ids})"))
    bind.execute(sa.text(f"DELETE FROM screens WHERE \"key\" = '{KEY}'"))
    op.drop_table("payouts")
    with op.batch_alter_table("users") as batch:
        batch.drop_column("withdraw_notified")
        batch.drop_column("withdraw_seen")
        batch.drop_column("withdraw_started_at")

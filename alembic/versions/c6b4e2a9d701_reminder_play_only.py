"""Remove reminder switches from the free-try notification, keeping Play and user preferences.

Revision ID: c6b4e2a9d701
Revises: b5d2e8f1a374
"""

from alembic import op
import sqlalchemy as sa

revision = "c6b4e2a9d701"
down_revision = "b5d2e8f1a374"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.get_bind().execute(
        sa.text(
            "DELETE FROM buttons WHERE screen_id IN "
            "(SELECT id FROM screens WHERE key = 'luck_reminder') "
            "AND action IN ('sys:luck_remind_off', 'sys:luck_remind_on')"
        )
    )


def downgrade() -> None:
    bind = op.get_bind()
    screen_id = bind.execute(
        sa.text("SELECT id FROM screens WHERE key = 'luck_reminder'")
    ).scalar()
    if screen_id is None:
        return
    for text, action in (
        ("🔕 Не напоминать", "sys:luck_remind_off"),
        ("🔔 Напоминать", "sys:luck_remind_on"),
    ):
        bind.execute(
            sa.text(
                'INSERT INTO buttons (screen_id, "row", pos, text, texts, action, visible) '
                'SELECT :s, COALESCE(MAX("row"), -1) + 1, 0, :t, \'{}\', :a, 1 '
                "FROM buttons WHERE screen_id = :s "
                "HAVING NOT EXISTS (SELECT 1 FROM buttons WHERE screen_id = :s AND action = :a)"
            ),
            {"s": screen_id, "t": text, "a": action},
        )

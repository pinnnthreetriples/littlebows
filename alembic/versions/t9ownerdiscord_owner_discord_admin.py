"""The owner's Discord account becomes an admin of the Discord panel.

Adds one row to `admins` when that Discord user has already started the bot and is not an admin
yet; any other database is left as it is. Nothing is changed or dropped.
"""

from alembic import op
import sqlalchemy as sa

revision = "t9ownerdiscord"
down_revision = "t8discordwheel"
branch_labels = None
depends_on = None

OWNER_DISCORD_ID = 1076926540429926470


def upgrade() -> None:
    bind = op.get_bind()
    params = {"u": OWNER_DISCORD_ID}
    started = bind.execute(sa.text("SELECT COUNT(*) FROM users WHERE id = :u"), params).scalar()
    listed = bind.execute(
        sa.text("SELECT COUNT(*) FROM admins WHERE user_id = :u"), params
    ).scalar()
    if started and not listed:
        bind.execute(
            sa.text("INSERT INTO admins (user_id, added_by) VALUES (:u, :u)"),
            params,
        )


def downgrade() -> None:
    op.get_bind().execute(
        sa.text("DELETE FROM admins WHERE user_id = :u AND added_by = :u"),
        {"u": OWNER_DISCORD_ID},
    )

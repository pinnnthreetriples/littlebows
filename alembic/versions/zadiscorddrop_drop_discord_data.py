"""Drops the data of the removed Discord bot.

DROPS DATA: the tables `discord_users` and `video_discord_sources`; the users of the Discord bot
(`users.platform = 'dc'`) with their rows in every table that names them by `user_id` or by a
foreign key to `users`; the column `users.platform`; the buttons `sys:pay_heleket`, `sys:wheel`
and `screen:wheel_spin` (a row they leave empty closes up); the screen `wheel_spin` with its
buttons and versions; the settings `heleket_enabled`, `discord_archive_guild_id`,
`discord_archive_channel_id`. The downgrade puts back the empty tables and the column (every
user «tg»); the data does not come back.
"""

import sqlalchemy as sa
from alembic import op

revision = "zadiscorddrop"
down_revision = "z9webplay"
branch_labels = None
depends_on = None

ACTIONS = ("sys:pay_heleket", "sys:wheel", "screen:wheel_spin")
SCREEN = "wheel_spin"
SETTINGS = ("heleket_enabled", "discord_archive_guild_id", "discord_archive_channel_id")


def _user_columns(bind) -> list[tuple[str, str]]:
    """(table, column) of every column that names a user: `user_id`, or a foreign key to users."""
    tables = bind.execute(
        sa.text("SELECT name FROM sqlite_master WHERE type = 'table' AND name != 'users'")
    ).scalars()
    found: set[tuple[str, str]] = set()
    for table in tables:
        quoted = table.replace('"', '""')
        names = {r[1] for r in bind.execute(sa.text(f'PRAGMA table_info("{quoted}")'))}
        if "user_id" in names:
            found.add((table, "user_id"))
        for fk in bind.execute(sa.text(f'PRAGMA foreign_key_list("{quoted}")')):
            if fk[2] == "users":
                found.add((table, fk[3]))
    return sorted(found)


def _drop_users(bind) -> None:
    ids = "SELECT id FROM users WHERE platform = 'dc'"
    if not bind.execute(sa.text(f"SELECT COUNT(*) FROM ({ids})")).scalar():
        return
    for table, column in _user_columns(bind):
        bind.execute(sa.text(f'DELETE FROM "{table}" WHERE "{column}" IN ({ids})'))
    bind.execute(sa.text(f"DELETE FROM users WHERE id IN ({ids})"))


def _drop_buttons(bind) -> None:
    marks = ", ".join(f"'{action}'" for action in ACTIONS)
    gone = bind.execute(
        sa.text(f"SELECT screen_id, row FROM buttons WHERE action IN ({marks}) ORDER BY row DESC")
    ).all()
    bind.execute(sa.text(f"DELETE FROM buttons WHERE action IN ({marks})"))
    for screen_id, row in gone:
        left = bind.execute(
            sa.text("SELECT COUNT(*) FROM buttons WHERE screen_id = :s AND row = :r"),
            {"s": screen_id, "r": row},
        ).scalar()
        if not left:
            bind.execute(
                sa.text("UPDATE buttons SET row = row - 1 WHERE screen_id = :s AND row > :r"),
                {"s": screen_id, "r": row},
            )


def _drop_screen(bind) -> None:
    ids = 'SELECT id FROM screens WHERE "key" = :k'
    for table in ("buttons", "screen_versions"):
        bind.execute(sa.text(f"DELETE FROM {table} WHERE screen_id IN ({ids})"), {"k": SCREEN})
    bind.execute(sa.text('DELETE FROM screens WHERE "key" = :k'), {"k": SCREEN})


def upgrade() -> None:
    bind = op.get_bind()
    _drop_users(bind)
    with op.batch_alter_table("users") as batch:
        batch.drop_column("platform")
    op.drop_index("ix_video_discord_sources_message_id", table_name="video_discord_sources")
    op.drop_index("ix_video_discord_sources_channel_id", table_name="video_discord_sources")
    op.drop_table("video_discord_sources")
    op.drop_table("discord_users")
    _drop_buttons(bind)
    _drop_screen(bind)
    keys = ", ".join(f"'{key}'" for key in SETTINGS)
    bind.execute(sa.text(f'DELETE FROM settings WHERE "key" IN ({keys})'))


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(
            sa.Column("platform", sa.String(length=2), server_default="tg", nullable=False)
        )
    op.create_table(
        "discord_users",
        sa.Column("id", sa.BigInteger(), autoincrement=False, nullable=False),
        sa.Column("username", sa.String(length=64), nullable=True),
        sa.Column("display_name", sa.String(length=128), nullable=False),
        sa.Column("lang", sa.String(length=8), nullable=True),
        sa.Column("locale", sa.String(length=16), nullable=True),
        sa.Column("banned", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(), nullable=True),
        sa.Column("dm_channel_id", sa.BigInteger(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "video_discord_sources",
        sa.Column("link_id", sa.Integer(), nullable=False),
        sa.Column("guild_id", sa.BigInteger(), nullable=False),
        sa.Column("channel_id", sa.BigInteger(), nullable=False),
        sa.Column("message_id", sa.BigInteger(), nullable=False),
        sa.Column("attachment_filename", sa.String(length=256), nullable=False),
        sa.Column("size", sa.BigInteger(), nullable=False),
        sa.ForeignKeyConstraint(["link_id"], ["video_links.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("link_id"),
    )
    op.create_index("ix_video_discord_sources_channel_id", "video_discord_sources", ["channel_id"])
    op.create_index("ix_video_discord_sources_message_id", "video_discord_sources", ["message_id"])

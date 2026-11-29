"""«🎡 Колесо фортуны» (Discord) on the games screen and its result screen.

Adds one button to the «Игры» screen of a database that already has it (Telegram never shows it:
the bot hides it) and the «Колесо фортуны» result screen. Nothing is changed or dropped.
"""

from alembic import op
import sqlalchemy as sa

revision = "t8discordwheel"
down_revision = "t7discordvideos"
branch_labels = None
depends_on = None

ACTION = "sys:wheel"
TEXT = "🎡 Колесо фортуны"
SCREEN = "wheel_spin"
BACK_ICON = "5249324237650414347"
# The result screen as seeded (services/seed_data.py), frozen here: (text, action, style, icon).
BUTTONS = (
    ("🔄 Крутить ещё", ACTION, "success", None),
    ("🎟 Купить попытки", "sys:tries", None, None),
    ("⬅️ Назад", "sys:games", "danger", BACK_ICON),
)


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def _add_screen(bind) -> None:
    if _screen_id(bind, SCREEN) is not None:
        return
    bind.execute(
        sa.text(
            "INSERT INTO screens (\"key\", title, text, entities) VALUES (:k, :title, :text, '[]')"
        ),
        {"k": SCREEN, "title": TEXT[2:], "text": TEXT},
    )
    screen = _screen_id(bind, SCREEN)
    for row, (text, action, style, icon) in enumerate(BUTTONS):
        bind.execute(
            sa.text(
                "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
                "icon_emoji_id, visible) VALUES (:s, :row, 0, :text, '{}', :a, :style, :icon, 1)"
            ),
            {"s": screen, "row": row, "text": text, "a": action, "style": style, "icon": icon},
        )


def upgrade() -> None:
    bind = op.get_bind()
    games = _screen_id(bind, "games")
    if games is None:
        return  # not seeded yet: the start-up seed makes both screens
    _add_screen(bind)
    own = {"s": games}
    if bind.execute(
        sa.text("SELECT COUNT(*) FROM buttons WHERE screen_id = :s AND action = :a"),
        {**own, "a": ACTION},
    ).scalar():
        return
    row = bind.execute(
        sa.text("SELECT MIN(row) FROM buttons WHERE screen_id = :s AND action = 'sys:tries'"), own
    ).scalar()
    if row is None:
        return  # the owner rebuilt the screen without the tries button: leave it as it is
    bind.execute(
        sa.text("UPDATE buttons SET row = row + 1 WHERE screen_id = :s AND row >= :row"),
        {**own, "row": row},
    )
    bind.execute(
        sa.text(
            "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, visible) "
            "VALUES (:s, :row, 0, :text, '{}', :a, 'success', 1)"
        ),
        {**own, "row": row, "text": TEXT, "a": ACTION},
    )


def downgrade() -> None:
    bind = op.get_bind()
    games = _screen_id(bind, "games")
    if games is not None:
        bind.execute(
            sa.text("DELETE FROM buttons WHERE screen_id = :s AND action = :a"),
            {"s": games, "a": ACTION},
        )
    ids = 'SELECT id FROM screens WHERE "key" = :k'
    bind.execute(sa.text(f"DELETE FROM buttons WHERE screen_id IN ({ids})"), {"k": SCREEN})
    bind.execute(sa.text(f"DELETE FROM screen_versions WHERE screen_id IN ({ids})"), {"k": SCREEN})
    bind.execute(sa.text('DELETE FROM screens WHERE "key" = :k'), {"k": SCREEN})

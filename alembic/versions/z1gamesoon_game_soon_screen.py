"""The screen «Идут технические работы»: what «Играть» shows a player while the owner keeps the game
closed (services/games/new_game.py).

ADDS ONLY. The screen «game_soon» with its back button is inserted when the database is seeded and
has none (a screen that exists is never overwritten; an unseeded base gets it from the start-up
seed, with its translations, which the start-up seed also gives this one). Nothing that exists is
changed, the owner's switch of the game included. The downgrade drops the screen.
"""

from alembic import op
import sqlalchemy as sa

revision = "z1gamesoon"
down_revision = "y1newbiechests"
branch_labels = None
depends_on = None

# Frozen copy of services/seed_data.py «game_soon».
TITLE = "Идут технические работы"
TEXT = "🛠 Идут технические работы\n\nСкоро вернёмся. Твои попытки сохранятся."
LABEL, ACTION = "⬅️ Назад", "screen:main"
STYLE, ICON = "danger", "5249324237650414347"


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def upgrade() -> None:
    bind = op.get_bind()
    if _screen_id(bind, "main") is None or _screen_id(bind, "game_soon") is not None:
        return  # not seeded yet (the start-up seed makes every screen), or the owner's own
    bind.execute(
        sa.text(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('game_soon', :title, :text, '[]', '{}')"
        ),
        {"title": TITLE, "text": TEXT},
    )
    bind.execute(
        sa.text(
            "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
            "icon_emoji_id, visible) VALUES (:s, 0, 0, :text, '{}', :a, :style, :icon, 1)"
        ),
        {
            "s": _screen_id(bind, "game_soon"),
            "text": LABEL,
            "a": ACTION,
            "style": STYLE,
            "icon": ICON,
        },
    )


def downgrade() -> None:
    bind = op.get_bind()
    ids = "SELECT id FROM screens WHERE \"key\" = 'game_soon'"
    bind.execute(sa.text(f"DELETE FROM buttons WHERE screen_id IN ({ids})"))
    bind.execute(sa.text(f"DELETE FROM screen_versions WHERE screen_id IN ({ids})"))
    bind.execute(sa.text("DELETE FROM screens WHERE \"key\" = 'game_soon'"))

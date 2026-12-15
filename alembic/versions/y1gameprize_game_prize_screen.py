"""The screen of videos won in a game: «🎁 Твой приз!» instead of «✅ Спасибо за покупку!».

ADDS ONLY. The screen «game_prize» with its two buttons is inserted when the database is seeded and
has none (a screen that exists is never overwritten; an unseeded base gets it from the start-up
seed, with its translations, which the start-up seed also gives this one). Nothing that exists is
changed: bought videos keep «video_bought». The downgrade drops the screen.
"""

from alembic import op
import sqlalchemy as sa

revision = "y1gameprize"
down_revision = "x8openholds"
branch_labels = None
depends_on = None

# Frozen copy of services/seed_data.py «game_prize».
TITLE = "Видео: приз из игры"
TEXT = "🎁 Твой приз!"
BUTTONS = (("📂МОЙ АРХИВ📂", "sys:archive"), ("🏠 В главное меню", "screen:main"))


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def upgrade() -> None:
    bind = op.get_bind()
    if _screen_id(bind, "main") is None or _screen_id(bind, "game_prize") is not None:
        return  # not seeded yet (the start-up seed makes every screen), or the owner's own
    bind.execute(
        sa.text(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('game_prize', :title, :text, '[]', '{}')"
        ),
        {"title": TITLE, "text": TEXT},
    )
    screen = _screen_id(bind, "game_prize")
    for row, (label, action) in enumerate(BUTTONS):
        bind.execute(
            sa.text(
                "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
                "icon_emoji_id, visible) VALUES (:s, :row, 0, :text, '{}', :a, NULL, NULL, 1)"
            ),
            {"s": screen, "row": row, "text": label, "a": action},
        )


def downgrade() -> None:
    bind = op.get_bind()
    ids = "SELECT id FROM screens WHERE \"key\" = 'game_prize'"
    bind.execute(sa.text(f"DELETE FROM buttons WHERE screen_id IN ({ids})"))
    bind.execute(sa.text(f"DELETE FROM screen_versions WHERE screen_id IN ({ids})"))
    bind.execute(sa.text("DELETE FROM screens WHERE \"key\" = 'game_prize'"))

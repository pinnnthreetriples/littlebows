"""Adds editable DB screen `web_play` opened by /start play and /start play_web_...

ADDS ONLY: inserts the `web_play` screen and its two rich buttons (`sys:web_play`,
`screen:main`) when the database is already seeded and has no `web_play` screen.
The downgrade deletes the screen and its buttons/versions.
"""

import sqlalchemy as sa
from alembic import op

revision = "z9webplay"
down_revision = "z9auditidx"
branch_labels = None
depends_on = None

TITLE = "Веб-версия: открыть игру в Telegram"
TEXT = "🎡 Твоя игра готова!\n\nНажми кнопку ниже, чтобы открыть колесо удачи прямо в Telegram."
BUTTONS = (
    (0, "🎡 Играть", "sys:web_play", "success"),
    (1, "🏠 В главное меню", "screen:main", "primary"),
)


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def upgrade() -> None:
    bind = op.get_bind()
    if _screen_id(bind, "main") is None or _screen_id(bind, "web_play") is not None:
        return
    bind.execute(
        sa.text(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('web_play', :title, :text, '[]', '{}')"
        ),
        {"title": TITLE, "text": TEXT},
    )
    screen_id = _screen_id(bind, "web_play")
    for row, text, action, style in BUTTONS:
        bind.execute(
            sa.text(
                "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
                "icon_emoji_id, visible) VALUES (:s, :r, 0, :text, '{}', :a, :style, NULL, 1)"
            ),
            {"s": screen_id, "r": row, "text": text, "a": action, "style": style},
        )


def downgrade() -> None:
    bind = op.get_bind()
    ids = "SELECT id FROM screens WHERE \"key\" = 'web_play'"
    bind.execute(sa.text(f"DELETE FROM buttons WHERE screen_id IN ({ids})"))
    bind.execute(sa.text(f"DELETE FROM screen_versions WHERE screen_id IN ({ids})"))
    bind.execute(sa.text("DELETE FROM screens WHERE \"key\" = 'web_play'"))

"""«Поддержка» is one screen with a link to the manager; the support conversation screens go.

The in-bot support conversation is retired. The screen `support` becomes a short text, a button
with the manager's link and «Назад»; the seven screens of the conversation (`support_write`,
`support_sent`, `support_history`, `support_entry`, `support_switch`, `support_stay`,
`support_error`) are deleted with their buttons; every `sys:support` button (the main menu's
«💬 Поддержка») now opens the screen `screen:support`. The support tables stay: the next change
drops them, on its own.

Revision ID: t4supportsimple
Revises: t3retention
"""

import sqlalchemy as sa
from alembic import op

revision = "t4supportsimple"
down_revision = "t3retention"
branch_labels = None
depends_on = None

# The owner changes the link in «🎨 Тексты и кнопки»; an empty link keeps the button hidden.
MANAGER_URL = ""
TITLE = "Поддержка"
TEXT = "💬 Поддержка\n\nЕсть вопрос или проблема? Напишите нашему менеджеру."
BACK_ICON = "5249324237650414347"
CONVERSATION = (
    "support_write",
    "support_sent",
    "support_history",
    "support_entry",
    "support_switch",
    "support_stay",
    "support_error",
)


def _screen_id(bind, key: str) -> int | None:
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :key'), {"key": key}).scalar()


def _remove(bind, screen_id: int) -> None:
    for table in ("buttons", "screen_versions"):
        bind.execute(sa.text(f"DELETE FROM {table} WHERE screen_id = :id"), {"id": screen_id})
    bind.execute(sa.text("DELETE FROM screens WHERE id = :id"), {"id": screen_id})


def _button(bind, screen_id: int, row: int, text: str, action: str, style, icon) -> None:
    bind.execute(
        sa.text(
            "INSERT INTO buttons (screen_id, row, pos, text, action, style, icon_emoji_id, "
            "visible, texts) VALUES (:id, :row, 0, :text, :action, :style, :icon, 1, '{}')"
        ),
        {"id": screen_id, "row": row, "text": text, "action": action, "style": style, "icon": icon},
    )


def upgrade() -> None:
    bind = op.get_bind()
    screen_id = _screen_id(bind, "support")
    values = {"title": TITLE, "text": TEXT, "entities": "[]", "texts": "{}"}
    if screen_id is None:
        bind.execute(
            sa.text(
                'INSERT INTO screens ("key", title, text, entities, texts) '
                "VALUES ('support', :title, :text, :entities, :texts)"
            ),
            values,
        )
        screen_id = _screen_id(bind, "support")
    else:
        bind.execute(
            sa.text(
                "UPDATE screens SET title = :title, text = :text, entities = :entities, "
                "texts = :texts WHERE id = :id"
            ),
            {**values, "id": screen_id},
        )
        for table in ("buttons", "screen_versions"):
            bind.execute(sa.text(f"DELETE FROM {table} WHERE screen_id = :id"), {"id": screen_id})
    _button(bind, screen_id, 0, "✉️ Написать менеджеру", f"url:{MANAGER_URL}", None, None)
    _button(bind, screen_id, 1, "⬅️ Назад", "screen:main", "danger", BACK_ICON)
    for key in CONVERSATION:
        old = _screen_id(bind, key)
        if old is not None:
            _remove(bind, old)
    bind.execute(
        sa.text("UPDATE buttons SET action = 'screen:support' WHERE action = 'sys:support'")
    )


def downgrade() -> None:
    """The conversation screens are not brought back: the code that served them is gone."""

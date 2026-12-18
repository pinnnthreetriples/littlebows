"""Button colours the owner asked for on 2026-12-18: «✍️ Своё количество» and «🎞 Пробники» of the
video screens, «🔄 Обновить» of the archive and «✉️ Написать менеджеру» of the support are blue
(style «primary»), as services/seed_data.py now seeds them.

REWRITES ONLY THE STYLE of these four buttons on those four screens, found by their action; their
text, icon and place stay. The downgrade puts back the colours seeded before (green for «Своё
количество», none for the rest).
"""

from alembic import op
import sqlalchemy as sa

revision = "z5blue"
down_revision = "z5videopeek"
branch_labels = None
depends_on = None

# (screen key, button action as a LIKE pattern, the style seeded before)
BUTTONS = [
    ("videos_regular", "sys:video_custom", "success"),
    ("videos_regular", "sys:samples", None),
    ("videos", "sys:samples", None),
    ("archive", "sys:archive", None),
    ("support", "url:%", None),  # the manager's link, whatever the owner set it to
]

SET_STYLE = sa.text(
    "UPDATE buttons SET style = :style WHERE action LIKE :action "
    "AND screen_id = (SELECT id FROM screens WHERE key = :key)"
)


def upgrade() -> None:
    bind = op.get_bind()
    for key, action, _old in BUTTONS:
        bind.execute(SET_STYLE, {"style": "primary", "action": action, "key": key})


def downgrade() -> None:
    bind = op.get_bind()
    for key, action, old in BUTTONS:
        bind.execute(SET_STYLE, {"style": old, "action": action, "key": key})

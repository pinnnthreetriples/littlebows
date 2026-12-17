"""«Ещё 2 видео — цена»: a button under bought videos.

ADDS one button to the screen «Видео: выданы» (`video_bought`) of a database that has it: the
slot `slot:video_more` on a first row of its own; the screen's other buttons move one row down.
The bot fills the slot under bought videos with a green «🎬 Ещё 2 видео — 120⭐» that opens the
payment screen of two videos (services/videos.py `more_rows`); under won videos it is empty.
The screen's text and other buttons are not changed. A screen that already has the slot is left
alone, so a second run changes nothing.

The downgrade takes the slot off and moves the rows back.
"""

from alembic import op
import sqlalchemy as sa

revision = "x2videomore"
down_revision = "x2langtext"
branch_labels = None
depends_on = None

SCREEN = "video_bought"
ACTION = "slot:video_more"
TEXT = "Ещё видео"


def _screen_id(bind):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": SCREEN}).scalar()


def upgrade() -> None:
    bind = op.get_bind()
    screen = _screen_id(bind)
    if screen is None:
        return
    own = {"s": screen, "a": ACTION}
    has = "SELECT COUNT(*) FROM buttons WHERE screen_id = :s AND action = :a"
    if bind.execute(sa.text(has), own).scalar():
        return
    first = bind.execute(sa.text("SELECT MIN(row) FROM buttons WHERE screen_id = :s"), own)
    row = first.scalar() or 0
    bind.execute(
        sa.text("UPDATE buttons SET row = row + 1 WHERE screen_id = :s AND row >= :row"),
        {"s": screen, "row": row},
    )
    bind.execute(
        sa.text(
            "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
            "icon_emoji_id, visible) VALUES (:s, :row, 0, :text, '{}', :a, NULL, NULL, 1)"
        ),
        {**own, "row": row, "text": TEXT},
    )


def downgrade() -> None:
    bind = op.get_bind()
    screen = _screen_id(bind)
    if screen is None:
        return
    own = {"s": screen, "a": ACTION}
    rows = bind.execute(
        sa.text("SELECT row FROM buttons WHERE screen_id = :s AND action = :a"), own
    ).scalars()
    for row in sorted(set(rows), reverse=True):
        bind.execute(
            sa.text("DELETE FROM buttons WHERE screen_id = :s AND row = :r AND action = :a"),
            {**own, "r": row},
        )
        left = "SELECT COUNT(*) FROM buttons WHERE screen_id = :s AND row = :r"
        if not bind.execute(sa.text(left), {"s": screen, "r": row}).scalar():
            bind.execute(
                sa.text("UPDATE buttons SET row = row - 1 WHERE screen_id = :s AND row > :r"),
                {"s": screen, "r": row},
            )

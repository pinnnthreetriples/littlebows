"""«🎞 Пробники»: the table of preview videos and the button that opens them.

ADDS the table `samples` (empty) and one button «🎞 Пробники» (`sys:samples`) to the screens
«Купить видео» (`videos`) and «Видео: обычное» (`videos_regular`) of a database that has them: a
row of its own right above the screen's «Назад» (that button and the rows under it move one row
down), or at the end when «Назад» is gone. The screens' texts and other buttons are not changed.
A screen that already has the button is left alone, so a second run changes nothing. The bot
shows the button to players only once a sample is visible.
"""

from alembic import op
import sqlalchemy as sa

revision = "v3samples"
down_revision = "v2newbiepings"
branch_labels = None
depends_on = None

ACTION = "sys:samples"
TEXT = "🎞 Пробники"
# screen -> the action of its «Назад» as seeded (services/seed_data.py)
SCREENS = {"videos": "screen:main", "videos_regular": "sys:videos"}


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def _add_button(bind, screen: int, back: str) -> None:
    own = {"s": screen}
    has = "SELECT COUNT(*) FROM buttons WHERE screen_id = :s AND action = :a"
    if bind.execute(sa.text(has), {**own, "a": ACTION}).scalar():
        return
    row = bind.execute(
        sa.text("SELECT MIN(row) FROM buttons WHERE screen_id = :s AND action = :a"),
        {**own, "a": back},
    ).scalar()
    if row is None:
        last = bind.execute(sa.text("SELECT MAX(row) FROM buttons WHERE screen_id = :s"), own)
        row = (last.scalar() or -1) + 1
    else:
        bind.execute(
            sa.text("UPDATE buttons SET row = row + 1 WHERE screen_id = :s AND row >= :row"),
            {**own, "row": row},
        )
    bind.execute(
        sa.text(
            "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
            "icon_emoji_id, visible) VALUES (:s, :row, 0, :text, '{}', :a, NULL, NULL, 1)"
        ),
        {**own, "row": row, "text": TEXT, "a": ACTION},
    )


def upgrade() -> None:
    op.create_table(
        "samples",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(64), nullable=False),
        sa.Column("description", sa.String(300), nullable=False, server_default=""),
        sa.Column("titles", sa.JSON(), nullable=False),
        sa.Column("texts", sa.JSON(), nullable=False),
        sa.Column("video_file_id", sa.String(255), nullable=False),
        sa.Column("cover_file_id", sa.String(255), nullable=True),
        sa.Column("video_path", sa.String(128), nullable=False),
        sa.Column("cover_path", sa.String(128), nullable=True),
        sa.Column("visible", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    bind = op.get_bind()
    for key, back in SCREENS.items():
        screen = _screen_id(bind, key)
        if screen is not None:
            _add_button(bind, screen, back)


def downgrade() -> None:
    bind = op.get_bind()
    for key in SCREENS:
        screen = _screen_id(bind, key)
        if screen is None:
            continue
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
            if not bind.execute(sa.text(left), {**own, "r": row}).scalar():
                bind.execute(
                    sa.text("UPDATE buttons SET row = row - 1 WHERE screen_id = :s AND row > :r"),
                    {**own, "r": row},
                )
    op.drop_table("samples")

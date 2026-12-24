"""The videos of the chests are paid with tries (services/games/video_price.py), and tries are bought
with the stars of the daily streak (services/games/tries_for_stars.py).

ADDS ONLY. `newbie_chests` and `sale_chests` get `price_tries`, empty for the offers made before it (they
take today's price), `paid_tries` and, of them, `paid_bought`; `sale_chests` also gets `unit_tries`. The star
columns keep what was paid in stars. The setting of the old price in stars, `newbie_chests_price`, stays in the
table unread, so the code before this one still finds it after a rollback; the offers made since keep a
price in stars too, so that code gives none of them away.

`star_moves` gets `request_id`, unique, empty for the moves made before it: the same purchase asked for
again takes nothing more.

The screen «luck_profile» of a seeded database gets «🎟 Купить попытки» on a row of its own above
«Играть»: the stars are not sold any more, so the profile sold nothing. A screen that has the button
is left alone; the owner's text and other buttons are not changed.
"""

import sqlalchemy as sa
from alembic import op

revision = "zn1videotries"
down_revision = "zm1peekeditor"
branch_labels = None
depends_on = None

TABLES = ("newbie_chests", "sale_chests")
PAID = ("paid_tries", "paid_bought")
REQUESTS = "uq_star_moves_request_id"
ACTION, PLAY = "sys:tries", "sys:luck_play"


def _profile(bind) -> int | None:
    return bind.execute(
        sa.text("SELECT id FROM screens WHERE \"key\" = 'luck_profile'")
    ).scalar()


def _row_of(bind, screen: int, action: str) -> int | None:
    found = "SELECT MIN(row) FROM buttons WHERE screen_id = :s AND action = :a"
    return bind.execute(sa.text(found), {"s": screen, "a": action}).scalar()


def _add_button(bind) -> None:
    screen = _profile(bind)
    if screen is None or _row_of(bind, screen, ACTION) is not None:
        return
    row = _row_of(bind, screen, PLAY) or 0
    at = {"s": screen, "row": row}
    down = "UPDATE buttons SET row = row + 1 WHERE screen_id = :s AND row >= :row"
    bind.execute(sa.text(down), at)
    bind.execute(
        sa.text(
            "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
            "icon_emoji_id, visible) VALUES (:s, :row, 0, '🎟 Купить попытки', '{}', :a, 'primary', "
            "NULL, 1)"
        ),
        {**at, "a": ACTION},
    )


def _take_button(bind) -> None:
    screen = _profile(bind)
    row = None if screen is None else _row_of(bind, screen, ACTION)
    if row is None:
        return
    at = {"s": screen, "row": row}
    gone = "DELETE FROM buttons WHERE screen_id = :s AND row = :row AND action = :a"
    bind.execute(sa.text(gone), {**at, "a": ACTION})
    left = "SELECT COUNT(*) FROM buttons WHERE screen_id = :s AND row = :row"
    if not bind.execute(sa.text(left), at).scalar():
        up = "UPDATE buttons SET row = row - 1 WHERE screen_id = :s AND row > :row"
        bind.execute(sa.text(up), at)


def upgrade() -> None:
    for table in TABLES:
        op.add_column(table, sa.Column("price_tries", sa.Integer(), nullable=True))
        for name in PAID:
            op.add_column(
                table, sa.Column(name, sa.Integer(), server_default="0", nullable=False)
            )
    op.add_column("sale_chests", sa.Column("unit_tries", sa.Integer(), nullable=True))
    op.add_column("star_moves", sa.Column("request_id", sa.String(64), nullable=True))
    op.create_index(REQUESTS, "star_moves", ["request_id"], unique=True)
    _add_button(op.get_bind())


def downgrade() -> None:
    _take_button(op.get_bind())
    op.drop_index(REQUESTS, "star_moves")
    op.drop_column("star_moves", "request_id")
    op.drop_column("sale_chests", "unit_tries")
    for table in TABLES:
        for name in (*PAID, "price_tries"):
            op.drop_column(table, name)

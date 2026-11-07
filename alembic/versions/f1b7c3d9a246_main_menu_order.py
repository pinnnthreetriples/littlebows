"""main menu order: video and luck zone on top, the folder and full access, language and support

Only the places of the six keys of «main» change, found by what they do: their text, colour and
translations stay as the owner left them. Any other button of that screen goes below them, in
its old order. Nothing is removed.

Revision ID: f1b7c3d9a246
Revises: e5c9b3a7d124
Create Date: 2026-11-07 22:00:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "f1b7c3d9a246"
down_revision: Union[str, Sequence[str], None] = "e5c9b3a7d124"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# As seeded (services/seed_data.py), frozen here: (row, pos, action).
ORDER = (
    (0, 0, "sys:videos"),
    (0, 1, "sys:games"),
    (1, 0, "sys:archive"),
    (1, 1, "sys:full_access"),
    (2, 0, "sys:language"),
    (2, 1, "sys:support"),
)


def upgrade() -> None:
    bind = op.get_bind()
    screen_id = bind.execute(sa.text("SELECT id FROM screens WHERE \"key\" = 'main'")).scalar()
    if screen_id is None:  # a fresh database: the seed makes the screen
        return
    place = {action: (row, pos) for row, pos, action in ORDER}
    buttons = bind.execute(
        sa.text("SELECT id, action FROM buttons WHERE screen_id = :s ORDER BY row, pos, id"),
        {"s": screen_id},
    ).all()
    extra = 0
    for button_id, action in buttons:
        if action in place:
            row, pos = place.pop(action)
        else:
            row, pos, extra = len(ORDER) // 2 + extra, 0, extra + 1
        bind.execute(
            sa.text("UPDATE buttons SET row = :row, pos = :pos WHERE id = :id"),
            {"row": row, "pos": pos, "id": button_id},
        )


def downgrade() -> None:
    """The old order is not brought back: the owner can move the keys in «🎨 Тексты и кнопки»."""

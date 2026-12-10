"""The count buttons of «Купить видео» become 1, 2 and 5.

CHANGES DATA. The setting `video_options` is rewritten to «1,2,5» only when it holds «10,15,25»
(spaces do not matter): with those buttons the smallest invoice was ten videos, and almost nobody
paid it. Any other value is the owner's own choice and stays. Nothing else is touched: no price,
no «Своё количество», no screen.

The downgrade puts «10,15,25» back only where «1,2,5» stands.
"""

from alembic import op
import sqlalchemy as sa

revision = "x1videobuttons"
down_revision = "w2wheelsectors"
branch_labels = None
depends_on = None

BIG, SMALL = "10,15,25", "1,2,5"


def _swap(old: str, new: str) -> None:
    op.get_bind().execute(
        sa.text(
            "UPDATE settings SET value = :new "
            "WHERE \"key\" = 'video_options' AND REPLACE(value, ' ', '') = :old"
        ),
        {"old": old, "new": new},
    )


def upgrade() -> None:
    _swap(BIG, SMALL)


def downgrade() -> None:
    _swap(SMALL, BIG)

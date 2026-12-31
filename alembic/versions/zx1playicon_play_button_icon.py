"""The «Играть» button of the luck profile wears 🎡 instead of the plain ▶️.

CHANGES ONLY: the label of the `sys:luck_play` button of a screen that still has the seeded
«▶️ Играть». A label the owner has edited is left as it is. The downgrade puts ▶️ back.
"""

import sqlalchemy as sa
from alembic import op

revision = "zx1playicon"
down_revision = "zw1fullgift"
branch_labels = None
depends_on = None

OLD, NEW = "▶️ Играть", "🎡 Играть"


def _rename(before: str, after: str) -> None:
    op.get_bind().execute(
        sa.text(
            "UPDATE buttons SET text = :after WHERE action = 'sys:luck_play' AND text = :before"
        ),
        {"before": before, "after": after},
    )


def upgrade() -> None:
    _rename(OLD, NEW)


def downgrade() -> None:
    _rename(NEW, OLD)

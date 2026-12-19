"""The videos' pieces are blurred less (the owner, 2026-12-19: «размытие сделать меньше»): every
piece made so far is cut again with the weaker blur.

REWRITES DATA: every row of `video_peeks` in the state «ready» goes back into the queue (state
«failed», no attempts, due at once, error «recut: weaker blur»). Its picture stays on the disk until
the new one is made; the queue then deletes it (services/peek_queue.py). Until a piece is cut again
the game shows that video without one. Nothing else is touched. The downgrade changes nothing: the
pieces cut with the weaker blur stay as they are.
"""

from alembic import op
import sqlalchemy as sa

revision = "z8peekrecut"
down_revision = "z7langtext"
branch_labels = None
depends_on = None

RECUT = sa.text(
    "UPDATE video_peeks SET state = 'failed', attempts = 0, next_at = '2000-01-01 00:00:00', "
    "error = 'recut: weaker blur' WHERE state = 'ready'"
)


def upgrade() -> None:
    op.get_bind().execute(RECUT)


def downgrade() -> None:
    pass

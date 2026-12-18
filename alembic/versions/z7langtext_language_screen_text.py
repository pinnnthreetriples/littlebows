"""The language picker says only «🌐 Choose your language» (the owner, 2026-12-18): one short line
is shown as plain text, without the quote the two lines got.

REWRITES ONLY THE TEXT of the screen «language», and only while it is the text seeded before: a
text the owner changed stays. The downgrade puts the two lines back the same way.
"""

from alembic import op
import sqlalchemy as sa

revision = "z7langtext"
down_revision = "z6peekrest"
branch_labels = None
depends_on = None

OLD = "🌐 Choose your language\nВыбери язык"
OLDER = "🌐 Choose your language\nВыберите язык"  # x2langtext's text, never reseeded since
NEW = "🌐 Choose your language"
SET_TEXT = sa.text("UPDATE screens SET text = :new WHERE \"key\" = 'language' AND text = :old")


def upgrade() -> None:
    for old in (OLD, OLDER):
        op.get_bind().execute(SET_TEXT, {"new": NEW, "old": old})


def downgrade() -> None:
    op.get_bind().execute(SET_TEXT, {"new": OLD, "old": NEW})

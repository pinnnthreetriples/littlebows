"""Stand only (never in a pull request): the test stand's database stands at this revision.

The stand ran an older line (z0standmerge, z1standmerge joining #199 and #201). Every migration of
that line is in the combined branch, now one chain ending in y1newbiechests; this empty revision
sits on top of it, so the stand's database needs no change. No schema or data change.
"""

revision = "z1standmerge"
down_revision = "y1newbiechests"
branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

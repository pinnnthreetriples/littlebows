"""Stand only (never in a pull request): joins the stand's own line with z1gamesoon (#206).

The stand's database stands at z1standmerge, an empty revision on top of y1newbiechests; the branch
that removes the old Mini App adds z1gamesoon on the same parent. No schema or data change.
"""

revision = "z2standmerge"
down_revision = ("z1standmerge", "z1gamesoon")
branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

"""Merge starter-video and video-widget migrations without rewriting either branch."""

revision = "s5videomerge"
down_revision = ("s4videosource", "w1videowidget")
branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

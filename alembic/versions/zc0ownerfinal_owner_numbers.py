"""The owner's numbers of 2026-12-21: 3 free videos a player in 7 days and no common weekly budget,
a withdrawal wagered twice, the room's sectors above 200 stars only after 200 Stars paid, and on
the wheel «+1 попытка» weighs 35, «+3 попытки» 20.

THIS MIGRATION REWRITES DATA, but only values still at their old defaults: a setting the owner
changed (or never stored: the new code default applies) and wheel weights he edited stay. The
downgrade puts the old values back where these ones still are."""

import sqlalchemy as sa
from alembic import op

revision = "zc0ownerfinal"
down_revision = "zb8salechests"
branch_labels = None
depends_on = None

SETTINGS = {  # key: (old, new)
    "game_week_video_cap": ("1", "3"),
    "game_week_video_budget": ("20", "0"),
    "withdraw_wager_x": ("1", "2"),
    "room_free_cap": ("350", "200"),
}
TRIES = {1: (50, 35), 3: (5, 20)}  # tries: (old weight, new weight) on the wheel


def _wheel_tier_id(bind) -> int | None:
    return bind.execute(
        sa.text(
            "SELECT t.id FROM game_tiers t JOIN games g ON g.id = t.game_id "
            "WHERE g.kind = 'wheel' ORDER BY t.level, t.id LIMIT 1"
        )
    ).scalar()


def _move(back: bool) -> None:
    bind = op.get_bind()
    for key, (old, new) in SETTINGS.items():
        was, now = (new, old) if back else (old, new)
        bind.execute(
            sa.text("UPDATE settings SET value = :now WHERE key = :k AND value = :was"),
            {"k": key, "was": was, "now": now},
        )
    tier_id = _wheel_tier_id(bind)
    if tier_id is None:
        return
    for tries, (old, new) in TRIES.items():
        was, now = (new, old) if back else (old, new)
        bind.execute(
            sa.text(
                "UPDATE game_prizes SET weight = :now WHERE tier_id = :t AND tries_count = :n "
                "AND videos_count = 0 AND discount_pct = 0 AND weight = :was"
            ),
            {"t": tier_id, "n": tries, "was": was, "now": now},
        )


def upgrade() -> None:
    _move(back=False)


def downgrade() -> None:
    _move(back=True)

"""The wheel gets its discount sectors: «Скидка 25%», «Скидка 50%» and «5 видео».

CHANGES DATA. On the wheel's tier it adds the sectors below that the tier does not have yet
(weight 8, 3 and 1; a bought try draws them with the same weight) and takes exactly the added
weight from the tier's empty prize («Пусто»), from its `weight` and from its `paid_weight`, each
only when more than that is there. So the sum of the weights stays what it was and every other
sector keeps its chance to the percent: the new chances come out of «Пусто» alone.

Nothing else is touched: no other prize, no weight of another sector, no setting, no limit. With
the weekly limit of videos per player («5 видео» is over it) a free or won try never draws
«5 видео»: it comes out with a bought try only (services/games/policy.py).

The downgrade leaves the sectors: it cannot tell them from the owner's own, and the previous
revision's downgrade drops the discounts altogether.
"""

from alembic import op
import sqlalchemy as sa

revision = "w2wheelsectors"
down_revision = "w1wheeldiscount"
branch_labels = None
depends_on = None

# (videos, discount percent, weight)
SECTORS = ((0, 25, 8), (0, 50, 3), (5, 0, 1))


def _tier(bind):
    return bind.execute(
        sa.text(
            "SELECT game_tiers.id FROM game_tiers JOIN games ON games.id = game_tiers.game_id "
            "WHERE games.kind = 'wheel' ORDER BY game_tiers.level, game_tiers.id LIMIT 1"
        )
    ).scalar()


def _add(bind, tier: int) -> int:
    """Inserts the sectors the tier lacks; the weight they took."""
    added = 0
    for videos, discount, weight in SECTORS:
        has = bind.execute(
            sa.text(
                "SELECT 1 FROM game_prizes WHERE tier_id = :t AND videos_count = :v "
                "AND tries_count = 0 AND discount_pct = :d"
            ),
            {"t": tier, "v": videos, "d": discount},
        ).scalar()
        if has is not None:
            continue
        bind.execute(
            sa.text(
                "INSERT INTO game_prizes (tier_id, videos_count, tries_count, discount_pct, "
                "weight, paid_weight, titles) VALUES (:t, :v, 0, :d, :w, :w, '{}')"
            ),
            {"t": tier, "v": videos, "d": discount, "w": weight},
        )
        added += weight
    return added


def upgrade() -> None:
    bind = op.get_bind()
    tier = _tier(bind)
    if tier is None:
        return
    added = _add(bind, tier)
    empty = bind.execute(
        sa.text(
            "SELECT id FROM game_prizes WHERE tier_id = :t AND videos_count = 0 "
            "AND tries_count = 0 AND discount_pct = 0 ORDER BY weight DESC, id LIMIT 1"
        ),
        {"t": tier},
    ).scalar()
    if not added or empty is None:
        return
    for column in ("weight", "paid_weight"):
        bind.execute(
            sa.text(
                f"UPDATE game_prizes SET {column} = {column} - :n WHERE id = :id AND {column} > :n"
            ),
            {"n": added, "id": empty},
        )


def downgrade() -> None:
    """Nothing: see the note above."""

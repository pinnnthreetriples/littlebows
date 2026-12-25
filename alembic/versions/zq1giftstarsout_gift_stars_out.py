"""The stars given for days in a row before the single account can be taken out too.

REWRITES BALANCES: `users.game_stars_out` becomes `game_stars` where it was less. The games give every
star to be taken out since 2026-12-25 (repos/wallet.py OUT_KINDS), but the gifts from before that were
left only to play with, and the profile showed them apart («на покупку попыток: 10 ★»). No star is
added or taken, no ledger row changes. A player who ever bought stars (a «topup» row) is left as he
is: bought stars are only to play with. Running it again changes nothing.

The downgrade changes nothing: which of the stars were those gifts is not kept.
"""

from alembic import op

revision = "zq1giftstarsout"
down_revision = "zp1nodice"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "UPDATE users SET game_stars_out = game_stars WHERE game_stars_out < game_stars "
        "AND NOT EXISTS (SELECT 1 FROM star_moves"
        " WHERE star_moves.user_id = users.id AND star_moves.kind = 'topup')"
    )


def downgrade() -> None:
    pass

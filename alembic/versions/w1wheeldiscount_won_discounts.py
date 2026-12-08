"""Discounts as game prizes: the prize's percent, the won discounts and their chat screen.

ADDS ONLY. The columns `game_prizes.discount_pct` and `game_plays.discount_pct` (0 for every row
there is: no prize is a discount yet), the table `won_discounts` (empty) and the screen
«game_discount» with its two buttons, inserted when the database is seeded and has none (a screen
that exists is never overwritten; an unseeded base gets it from the start-up seed, with its
translations). No prize, weight or chance is changed: the wheel plays exactly as before until the
owner adds a discount sector. The downgrade drops what this added.
"""

from alembic import op
import sqlalchemy as sa

revision = "w1wheeldiscount"
down_revision = "v3samples"
branch_labels = None
depends_on = None

# Frozen copy of services/seed_data.py «game_discount».
TITLE = "Скидка из рулетки"
TEXT = (
    "Действует 24 часа на любое количество обычных видео.\n\n"
    "💡 Скидка одна на всю покупку. На 1 видео она сэкономит {one}, на {count} видео — уже "
    "{many}. Бери от {count}!"
)
BUTTONS = (
    ("Количество со скидкой", "slot:discount_options", None),
    ("✍️ Своё количество", "sys:video_custom", None),
)


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def _insert_screen(bind) -> None:
    bind.execute(
        sa.text(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('game_discount', :title, :text, '[]', '{}')"
        ),
        {"title": TITLE, "text": TEXT},
    )
    screen = _screen_id(bind, "game_discount")
    for row, (label, action, style) in enumerate(BUTTONS):
        bind.execute(
            sa.text(
                "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
                "icon_emoji_id, visible) VALUES (:s, :row, 0, :text, '{}', :a, :style, NULL, 1)"
            ),
            {"s": screen, "row": row, "text": label, "a": action, "style": style},
        )


def upgrade() -> None:
    for table in ("game_prizes", "game_plays"):
        with op.batch_alter_table(table) as batch:
            batch.add_column(
                sa.Column("discount_pct", sa.Integer(), nullable=False, server_default="0")
            )
    op.create_table(
        "won_discounts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.BigInteger(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "promo_id",
            sa.Integer(),
            sa.ForeignKey("promo_codes.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "play_id",
            sa.Integer(),
            sa.ForeignKey("game_plays.id", ondelete="SET NULL"),
            nullable=True,
            unique=True,
        ),
        sa.Column(
            "game_id", sa.Integer(), sa.ForeignKey("games.id", ondelete="SET NULL"), nullable=True
        ),
        sa.Column("percent", sa.Integer(), nullable=False),
        sa.Column("won_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_won_discounts_user_id", "won_discounts", ["user_id"])
    op.create_index("ix_won_discounts_promo_id", "won_discounts", ["promo_id"])
    bind = op.get_bind()
    if _screen_id(bind, "main") is not None and _screen_id(bind, "game_discount") is None:
        _insert_screen(bind)


def downgrade() -> None:
    bind = op.get_bind()
    ids = "SELECT id FROM screens WHERE \"key\" = 'game_discount'"
    bind.execute(sa.text(f"DELETE FROM buttons WHERE screen_id IN ({ids})"))
    bind.execute(sa.text(f"DELETE FROM screen_versions WHERE screen_id IN ({ids})"))
    bind.execute(sa.text("DELETE FROM screens WHERE \"key\" = 'game_discount'"))
    op.drop_index("ix_won_discounts_promo_id", "won_discounts")
    op.drop_index("ix_won_discounts_user_id", "won_discounts")
    op.drop_table("won_discounts")
    for table in ("game_plays", "game_prizes"):
        with op.batch_alter_table(table) as batch:
            batch.drop_column("discount_pct")

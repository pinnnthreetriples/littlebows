"""The newbie's offer: the personal discount and the chat's offer screen.

ADDS ONLY. The table `personal_discounts` (one row per person who got their discount), the column
`newbie_runs.offer_at` (when the run's offer was made; NULL for the runs finished before) and the
screen «newbie_offer» with its two buttons, inserted when the database is seeded and has none (a
screen that exists is never overwritten; an unseeded base gets it from the start-up seed, with its
translations). Nothing that exists is changed. The downgrade drops what this added.
"""

from alembic import op
import sqlalchemy as sa

revision = "u9newbieoffer"
down_revision = "u8videocounts"
branch_labels = None
depends_on = None

# Frozen copy of services/seed_data.py «newbie_offer».
TITLE = "Оффер новичку"
TEXT = "Сутки действует скидка 50% на первую покупку видео."
BUTTONS = (
    ("🎬 Купить видео −50%", "sys:videos_regular", "success"),
    ("🎟 5 попыток", "sys:offer_tries", None),
)


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def _insert_screen(bind) -> None:
    bind.execute(
        sa.text(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('newbie_offer', :title, :text, '[]', '{}')"
        ),
        {"title": TITLE, "text": TEXT},
    )
    screen = _screen_id(bind, "newbie_offer")
    for row, (label, action, style) in enumerate(BUTTONS):
        bind.execute(
            sa.text(
                "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
                "icon_emoji_id, visible) VALUES (:s, :row, 0, :text, '{}', :a, :style, NULL, 1)"
            ),
            {"s": screen, "row": row, "text": label, "a": action, "style": style},
        )


def upgrade() -> None:
    op.create_table(
        "personal_discounts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.BigInteger(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column(
            "promo_id",
            sa.Integer(),
            sa.ForeignKey("promo_codes.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("reason", sa.String(16), nullable=False),
        sa.Column("granted_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_personal_discounts_promo_id", "personal_discounts", ["promo_id"])
    with op.batch_alter_table("newbie_runs") as batch:
        batch.add_column(sa.Column("offer_at", sa.DateTime(), nullable=True))
    bind = op.get_bind()
    if _screen_id(bind, "main") is not None and _screen_id(bind, "newbie_offer") is None:
        _insert_screen(bind)


def downgrade() -> None:
    bind = op.get_bind()
    ids = "SELECT id FROM screens WHERE \"key\" = 'newbie_offer'"
    bind.execute(sa.text(f"DELETE FROM buttons WHERE screen_id IN ({ids})"))
    bind.execute(sa.text(f"DELETE FROM screen_versions WHERE screen_id IN ({ids})"))
    bind.execute(sa.text("DELETE FROM screens WHERE \"key\" = 'newbie_offer'"))
    with op.batch_alter_table("newbie_runs") as batch:
        batch.drop_column("offer_at")
    op.drop_index("ix_personal_discounts_promo_id", "personal_discounts")
    op.drop_table("personal_discounts")

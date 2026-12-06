"""The newbie's timed messages (services/newbie_pings.py).

ADDS the table `newbie_pings` (one row per message a person was sent) and the five screens
«ping_*» with their buttons, inserted when the database is seeded and has none (a screen that
exists is never overwritten; an unseeded base gets them from the start-up seed, with their
translations).

CHANGES DATA: the automatic notification «Скидка новичкам» is switched off (`enabled = 0`); these
messages replace it. Its rule, screen and statistics stay. The downgrade drops the table and the
screens and leaves that notification off: switching it on again is the owner's call.
"""

from alembic import op
import sqlalchemy as sa

revision = "v1newbiepings"
down_revision = "u9newbieoffer"
branch_labels = None
depends_on = None

# Frozen copy of services/seed_data.py PING_SCREENS.
DISCOUNT = "дарю тебе личную скидку 50% на первую покупку видео. Она действует сутки."
BUY = ("🎬 Купить видео −50%", "sys:videos_regular", "success")
PLAY = ("Играть", "slot:play", None)
SCREENS = (
    ("ping_no_luck", "Новичку: скидка (Зону удачи не открывал)", DISCOUNT, BUY),
    ("ping_free_try", "Новичку: бесплатная попытка ждёт", "тебя ждёт бесплатная попытка 🎁", PLAY),
    ("ping_luck_discount", "Новичку: скидка (не крутил)", DISCOUNT, BUY),
    ("ping_left_try", "Новичку: осталась попытка", "у тебя осталась попытка 🎯", PLAY),
    ("ping_burns", "Новичку: скидка сгорит", "скидка 50% сгорит через 3 часа ⏳", BUY),
)
OLD_NOTICE = "Скидка новичкам"


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def _insert_screen(bind, key: str, title: str, text: str, button: tuple) -> None:
    bind.execute(
        sa.text(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES (:key, :title, :text, '[]', '{}')"
        ),
        {"key": key, "title": title, "text": text},
    )
    label, action, style = button
    bind.execute(
        sa.text(
            "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
            "icon_emoji_id, visible) VALUES (:s, 0, 0, :text, '{}', :a, :style, NULL, 1)"
        ),
        {"s": _screen_id(bind, key), "text": label, "a": action, "style": style},
    )


def upgrade() -> None:
    op.create_table(
        "newbie_pings",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.BigInteger(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("status", sa.String(8), nullable=False),
        sa.Column("sent_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("user_id", "kind"),
    )
    bind = op.get_bind()
    if _screen_id(bind, "main") is not None:
        for key, title, text, button in SCREENS:
            if _screen_id(bind, key) is None:
                _insert_screen(bind, key, title, text, button)
    bind.execute(
        sa.text("UPDATE auto_notices SET enabled = 0 WHERE title = :t"), {"t": OLD_NOTICE}
    )


def downgrade() -> None:
    bind = op.get_bind()
    keys = ", ".join(f"'{key}'" for key, *_ in SCREENS)
    ids = f'SELECT id FROM screens WHERE "key" IN ({keys})'
    bind.execute(sa.text(f"DELETE FROM buttons WHERE screen_id IN ({ids})"))
    bind.execute(sa.text(f"DELETE FROM screen_versions WHERE screen_id IN ({ids})"))
    bind.execute(sa.text(f'DELETE FROM screens WHERE "key" IN ({keys})'))
    op.drop_table("newbie_pings")

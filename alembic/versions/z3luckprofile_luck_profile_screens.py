"""«🍀 Зона удачи» becomes the player's profile in Telegram: the screens «luck_profile» (the numbers,
«Пополнить», «Вывести», «Играть») and «stars_topup» (the packs of game stars).

ADDS ONLY. Both screens with their buttons are inserted when the database is seeded and has them not
(a screen that exists is never overwritten; an unseeded base gets them from the start-up seed, with
their translations, which the start-up seed also gives these). The screen «games» is not touched:
Discord still shows it, and Telegram shows it while no game can be played. The downgrade drops the
two screens.
"""

from alembic import op
import sqlalchemy as sa

revision = "z3luckprofile"
down_revision = "z2oneoff"
branch_labels = None
depends_on = None

BACK_ICON = "5249324237650414347"
# Frozen copy of services/seed_wallet.py: key -> (title, text, [(row, pos, label, action, style,
# icon)]).
SCREENS = {
    "luck_profile": (
        "Зона удачи (профиль)",
        "🍀 Зона удачи",
        [
            (0, 0, "⭐ Пополнить", "sys:stars_topup", "primary", None),
            (0, 1, "💸 Вывести", "sys:stars_withdraw", "primary", None),
            (1, 0, "▶️ Играть", "sys:luck_play", "success", None),
            (2, 0, "⬅️ Назад", "screen:main", "danger", BACK_ICON),
        ],
    ),
    "stars_topup": (
        "Пополнить звёзды",
        "⭐ Сколько звёзд пополнить?",
        [
            (0, 0, "Пакеты", "slot:star_packs", None, None),
            (1, 0, "⬅️ Назад", "sys:games", "danger", BACK_ICON),
        ],
    ),
}


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def upgrade() -> None:
    bind = op.get_bind()
    if _screen_id(bind, "main") is None:
        return  # not seeded yet: the start-up seed makes every screen
    for key, (title, text, buttons) in SCREENS.items():
        if _screen_id(bind, key) is not None:
            continue  # the owner's own
        bind.execute(
            sa.text(
                'INSERT INTO screens ("key", title, text, entities, texts) '
                "VALUES (:key, :title, :text, '[]', '{}')"
            ),
            {"key": key, "title": title, "text": text},
        )
        screen = _screen_id(bind, key)
        for row, pos, label, action, style, icon in buttons:
            bind.execute(
                sa.text(
                    "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
                    "icon_emoji_id, visible) VALUES (:s, :row, :pos, :text, '{}', :a, :style, "
                    ":icon, 1)"
                ),
                {
                    "s": screen,
                    "row": row,
                    "pos": pos,
                    "text": label,
                    "a": action,
                    "style": style,
                    "icon": icon,
                },
            )


def downgrade() -> None:
    bind = op.get_bind()
    keys = "('luck_profile', 'stars_topup')"
    ids = f'SELECT id FROM screens WHERE "key" IN {keys}'
    bind.execute(sa.text(f"DELETE FROM buttons WHERE screen_id IN ({ids})"))
    bind.execute(sa.text(f"DELETE FROM screen_versions WHERE screen_id IN ({ids})"))
    bind.execute(sa.text(f'DELETE FROM screens WHERE "key" IN {keys}'))

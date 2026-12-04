"""Premium videos: the buyer's screens and the media options of an offer's card.

ADDS ONLY. Two columns on `premium_offers` (`media_spoiler`, `media_caption_above`: how the card's
picture, GIF or video is shown) and six screens (the list of offers, the card, «sold out», «already
yours» and the two ways a payment can end without the video) for databases that already exist.
A screen that exists is never overwritten. Nothing is rewritten, and nothing is on sale until an
admin publishes an offer. The downgrade drops the six screens and the two columns.
"""

from alembic import op
import sqlalchemy as sa

revision = "u5premiumscreens"
down_revision = "u4premium"
branch_labels = None
depends_on = None

BACK_ICON = "5249324237650414347"
# The screens as seeded (services/seed_premium.py), frozen here: (title, text, buttons), a button is
# (text, action, style, icon).
HOME = ("🏠 В главное меню", "screen:main", None, None)
SUPPORT = ("✉️ Написать менеджеру", "screen:support", "primary", None)
ARCHIVE = ("📂МОЙ АРХИВ📂", "sys:archive", None, None)
TO_LIST = ("⬅️ Назад", "sys:premium_list", "danger", BACK_ICON)
SCREENS = {
    "premium_list": (
        "Премиум: список выпусков",
        "💎 Премиум-видео\n\nВыберите выпуск:",
        (
            ("Выпуски", "slot:premium_offers", None, None),
            ("⬅️ Назад", "sys:videos", "danger", BACK_ICON),
        ),
    ),
    "premium_card": (
        "Премиум: карточка выпуска",
        "Эксклюзивное видео в ограниченном тираже.",
        (("💎 Купить", "sys:premium_buy", "success", None), TO_LIST),
    ),
    "premium_sold_out": (
        "Премиум: распродано",
        "🔥 Распродано. Все копии этого выпуска уже куплены.",
        (TO_LIST,),
    ),
    "premium_owned": (
        "Премиум: уже у вас",
        "✅ Это видео уже у вас: оно лежит в разделе «Мой архив».",
        (ARCHIVE, TO_LIST),
    ),
    "premium_undelivered": (
        "Премиум: не удалось выдать",
        "Оплата получена, но отправить видео не получилось. "
        "Напишите в поддержку: мы выдадим видео или вернём деньги.",
        (SUPPORT, HOME),
    ),
    "premium_duplicate": (
        "Премиум: повторная оплата",
        "Это видео у вас уже есть: оно лежит в разделе «Мой архив». "
        "Повторная оплата будет возвращена, напишите в поддержку.",
        (ARCHIVE, SUPPORT, HOME),
    ),
}
COLUMNS = ("media_spoiler", "media_caption_above")


def _present() -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns("premium_offers")}


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def _insert_screen(bind, key: str, spec: tuple) -> None:
    title, text, buttons = spec
    bind.execute(
        sa.text(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES (:k, :title, :text, '[]', '{}')"
        ),
        {"k": key, "title": title, "text": text},
    )
    screen = _screen_id(bind, key)
    for row, (label, action, style, icon) in enumerate(buttons):
        bind.execute(
            sa.text(
                "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
                "icon_emoji_id, visible) VALUES (:s, :row, 0, :text, '{}', :a, :style, :icon, 1)"
            ),
            {"s": screen, "row": row, "text": label, "a": action, "style": style, "icon": icon},
        )


def _drop_screen(bind, key: str) -> None:
    ids = 'SELECT id FROM screens WHERE "key" = :k'
    bind.execute(sa.text(f"DELETE FROM buttons WHERE screen_id IN ({ids})"), {"k": key})
    bind.execute(sa.text(f"DELETE FROM screen_versions WHERE screen_id IN ({ids})"), {"k": key})
    bind.execute(sa.text('DELETE FROM screens WHERE "key" = :k'), {"k": key})


def upgrade() -> None:
    missing = [name for name in COLUMNS if name not in _present()]
    if missing:
        with op.batch_alter_table("premium_offers") as batch:
            for name in missing:
                batch.add_column(
                    sa.Column(name, sa.Boolean(), server_default="0", nullable=False)
                )
    bind = op.get_bind()
    if _screen_id(bind, "main") is None:
        return  # not seeded yet: the start-up seed makes every screen
    for key, spec in SCREENS.items():
        if _screen_id(bind, key) is None:
            _insert_screen(bind, key, spec)


def downgrade() -> None:
    bind = op.get_bind()
    for key in SCREENS:
        _drop_screen(bind, key)
    drop = [name for name in COLUMNS if name in _present()]
    if drop:
        with op.batch_alter_table("premium_offers") as batch:
            for name in drop:
                batch.drop_column(name)

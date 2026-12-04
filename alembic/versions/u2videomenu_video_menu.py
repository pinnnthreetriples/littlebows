"""«🎬 Купить видео» becomes a two-level menu: «Обычное видео» and «Премиум видео».

REWRITES DATA. The screen `videos` is renamed to `videos_regular` by id, so its text, entities,
translations, photo, versions and buttons (the owner's edits) move with it; a new screen `videos`
(the chooser) and `premium_empty` are inserted. Three back buttons are pointed at the new places,
only where they still hold the factory label and action. Buttons of other screens that open `sys:videos` are
left alone: they now open the chooser.

The downgrade drops the chooser and `premium_empty`, renames `videos_regular` back to `videos` and
puts the three actions back. A code rollback does not undo this migration.
"""

from alembic import op
import sqlalchemy as sa

revision = "u2videomenu"
down_revision = "t9ownerdiscord"
branch_labels = None
depends_on = None

BACK_ICON = "5249324237650414347"
OLD_TITLE, REGULAR_TITLE = "Купить видео", "Видео: обычное"
# New screens as seeded (services/seed_data.py), frozen here: (title, text, buttons), a button is
# (text, action, style, icon).
BACK = "⬅️ Назад"
BACK_HOME = (BACK, "screen:main", "danger", BACK_ICON)
BACK_CHOOSER = (BACK, "sys:videos", "danger", BACK_ICON)
CHOOSER = (
    OLD_TITLE,
    "Выберите, какое видео вы хотите.",
    (
        ("Обычное видео", "sys:videos_regular", None, None),
        ("Премиум видео", "sys:videos_premium", "success", None),
        BACK_HOME,
    ),
)
PREMIUM_EMPTY = (
    "Видео: премиум раскуплен",
    "Премиум-видео раскуплены. Ожидайте пополнения эксклюзива.",
    (BACK_CHOOSER,),
)
# «⬅️ Назад» buttons that follow the rename: (screen key, the action before, the action after).
RETARGETS = (
    ("videos_regular", "screen:main", "sys:videos"),
    ("videos_soon", "screen:main", "sys:videos"),
    ("video_count", "sys:videos", "sys:videos_regular"),
)


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def _insert(bind, key: str, spec: tuple) -> None:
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


def _retarget(bind, key: str, before: str, after: str) -> None:
    bind.execute(
        sa.text(
            "UPDATE buttons SET action = :after WHERE action = :before AND text = :back "
            'AND screen_id IN (SELECT id FROM screens WHERE "key" = :k)'
        ),
        {"k": key, "before": before, "after": after, "back": BACK},
    )


def _drop(bind, key: str) -> None:
    ids = 'SELECT id FROM screens WHERE "key" = :k'
    bind.execute(sa.text(f"DELETE FROM buttons WHERE screen_id IN ({ids})"), {"k": key})
    bind.execute(sa.text(f"DELETE FROM screen_versions WHERE screen_id IN ({ids})"), {"k": key})
    bind.execute(sa.text('DELETE FROM screens WHERE "key" = :k'), {"k": key})


def _rename(bind, screen_id: int, key: str, title: tuple[str, str]) -> None:
    bind.execute(
        sa.text('UPDATE screens SET "key" = :k WHERE id = :id'), {"k": key, "id": screen_id}
    )
    bind.execute(  # a title the owner changed stays
        sa.text("UPDATE screens SET title = :new WHERE id = :id AND title = :old"),
        {"id": screen_id, "old": title[0], "new": title[1]},
    )


def upgrade() -> None:
    bind = op.get_bind()
    if _screen_id(bind, "main") is None:
        return  # not seeded yet: the start-up seed makes every screen
    old, regular = _screen_id(bind, "videos"), _screen_id(bind, "videos_regular")
    if old is not None and regular is None:
        _rename(bind, old, "videos_regular", (OLD_TITLE, REGULAR_TITLE))
        for key, before, after in RETARGETS:
            _retarget(bind, key, before, after)
    for key, spec in (("videos", CHOOSER), ("premium_empty", PREMIUM_EMPTY)):
        if _screen_id(bind, key) is None:
            _insert(bind, key, spec)


def _is_chooser(bind) -> bool:
    found = bind.execute(
        sa.text(
            "SELECT COUNT(*) FROM buttons WHERE action = :a "
            'AND screen_id IN (SELECT id FROM screens WHERE "key" = :k)'
        ),
        {"a": "sys:videos_regular", "k": "videos"},
    ).scalar()
    return bool(found)


def downgrade() -> None:
    bind = op.get_bind()
    _drop(bind, "premium_empty")
    _drop(bind, "videos_premium")
    regular = _screen_id(bind, "videos_regular")
    if regular is None and not _is_chooser(bind):
        return
    for key, before, after in RETARGETS:
        _retarget(bind, key, after, before)
    _drop(bind, "videos")
    if regular is not None:
        _rename(bind, regular, "videos", (REGULAR_TITLE, OLD_TITLE))

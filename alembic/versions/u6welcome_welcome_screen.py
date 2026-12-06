"""The welcome of a new account: `users.welcomed`, the «welcome» screen and the text of «main».

ADDS, AND REWRITES ONE TEXT. The column `users.welcomed` is added (if missing) and every user that
exists now is marked welcomed: only accounts created from now on see the welcome. The screen
«welcome» with its two buttons is inserted when the database is seeded and has none (a screen that
exists is never overwritten). The text of «main» drops «Добро пожаловать! » only when it is still
exactly the old default with no formatting; then each translation in `main.texts` that equals the
old shipped one of its language is removed, so the start-up seed fills in the new one. A text the
owner edited, and a translation the owner changed, stay. The downgrade drops the screen and the
column; the text of «main» is not restored.
"""

import json

from alembic import op
import sqlalchemy as sa

revision = "u6welcome"
down_revision = "u5premiumscreens"
branch_labels = None
depends_on = None

WELCOME = (
    "Приветствие",
    "Здесь закрытый архив приватных видео. В рулетке можно выиграть видео бесплатно — "
    "первая попытка уже твоя.",
    (
        ("🎁 Крутить бесплатно", "sys:welcome_play", "success"),
        ("В меню", "screen:main", None),
    ),
)
OLD_MAIN = "Добро пожаловать! Выберите раздел в меню внизу."
NEW_MAIN = "Выберите раздел в меню внизу."
# The shipped translations of the old text of «main» (locales/*.json), frozen here.
OLD_TRANSLATIONS = {
    "ar": "مرحبًا! اختر قسمًا من القائمة في الأسفل.",
    "de": "Willkommen! Wähle unten im Menü einen Bereich.",
    "en": "Welcome! Choose a section in the menu below.",
    "es": "¡Bienvenido! Elige una sección en el menú de abajo.",
    "fr": "Bienvenue ! Choisissez une section dans le menu ci-dessous.",
    "it": "Benvenuto! Scegli una sezione nel menu qui sotto.",
    "nl": "Welkom! Kies hieronder in het menu een onderdeel.",
    "pl": "Witaj! Wybierz dział w menu poniżej.",
    "pt": "Bem-vindo! Escolha uma seção no menu abaixo.",
    "tr": "Hoş geldiniz! Aşağıdaki menüden bir bölüm seçin.",
    "uk": "Ласкаво просимо! Оберіть розділ у меню внизу.",
}


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def _has_column() -> bool:
    return "welcomed" in {c["name"] for c in sa.inspect(op.get_bind()).get_columns("users")}


def _insert_welcome(bind) -> None:
    title, text, buttons = WELCOME
    bind.execute(
        sa.text(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('welcome', :title, :text, '[]', '{}')"
        ),
        {"title": title, "text": text},
    )
    screen = _screen_id(bind, "welcome")
    for row, (label, action, style) in enumerate(buttons):
        bind.execute(
            sa.text(
                "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
                "icon_emoji_id, visible) VALUES (:s, :row, 0, :text, '{}', :a, :style, NULL, 1)"
            ),
            {"s": screen, "row": row, "text": label, "a": action, "style": style},
        )


def _renew_main(bind) -> None:
    row = bind.execute(
        sa.text("SELECT id, text, entities, texts FROM screens WHERE \"key\" = 'main'")
    ).first()
    if row is None or row.text != OLD_MAIN or json.loads(row.entities or "[]"):
        return
    texts = json.loads(row.texts or "{}")
    kept = {
        lang: value
        for lang, value in texts.items()
        if (value.get("text") if isinstance(value, dict) else value) != OLD_TRANSLATIONS.get(lang)
    }
    bind.execute(
        sa.text("UPDATE screens SET text = :text, texts = :texts WHERE id = :id"),
        {"text": NEW_MAIN, "texts": json.dumps(kept), "id": row.id},
    )


def upgrade() -> None:
    if not _has_column():
        with op.batch_alter_table("users") as batch:
            batch.add_column(sa.Column("welcomed", sa.Boolean(), server_default="0", nullable=False))
        op.execute("UPDATE users SET welcomed = 1")
    bind = op.get_bind()
    if _screen_id(bind, "main") is None:
        return  # not seeded yet: the start-up seed makes every screen
    if _screen_id(bind, "welcome") is None:
        _insert_welcome(bind)
    _renew_main(bind)


def downgrade() -> None:
    bind = op.get_bind()
    ids = "SELECT id FROM screens WHERE \"key\" = 'welcome'"
    bind.execute(sa.text(f"DELETE FROM buttons WHERE screen_id IN ({ids})"))
    bind.execute(sa.text(f"DELETE FROM screen_versions WHERE screen_id IN ({ids})"))
    bind.execute(sa.text("DELETE FROM screens WHERE \"key\" = 'welcome'"))
    if _has_column():
        with op.batch_alter_table("users") as batch:
            batch.drop_column("welcomed")

"""«Аккаунт с сайта перенесён» calls to a free video instead of the web version.

REWRITES A DEFAULT TEXT AND BUTTON ONLY WHERE NOBODY HAS TOUCHED THEM; deletes nothing. The screen
`web_moved` loses «Чтобы продолжить в браузере, открой веб-версию…» for «🎬 Видео можно получить
бесплатно — жми кнопку ниже.», and its «Открыть» (`slot:web_open`, the one-time link to the site)
becomes «🎁 Получить видео бесплатно» (`sys:samples`, the game with «ВИДЕО БЕСПЛАТНО»), green.

The text changes only while it is still one of the old defaults with no formatting; its shipped
translations go, so the start-up seed puts in the new ones (the owner's own stay). The button
changes only while it is still «Открыть» with `slot:web_open`; its shipped translations go too.
Running it again changes nothing. The downgrade puts the old text and button back where the new
ones are still untouched.
"""

import json

import sqlalchemy as sa
from alembic import op

revision = "zb4movedvideo"
down_revision = "zb3videoui"
branch_labels = None
depends_on = None

HEAD = "✅ Аккаунт с сайта перенесён в Telegram: покупки, попытки и призы теперь здесь.\n\n"
OLD_TEXTS = (
    HEAD + "Чтобы продолжить в браузере, открой веб-версию кнопкой ниже — ссылка одноразовая.",
    HEAD + "Чтобы продолжить в браузере, откройте веб-версию кнопкой ниже — ссылка одноразовая.",
)
NEW_TEXT = HEAD + "🎬 Видео можно получить бесплатно — жми кнопку ниже."
OLD_BUTTON = ("Открыть", "slot:web_open", None)
NEW_BUTTON = ("🎁 Получить видео бесплатно", "sys:samples", "success")


def _own(texts: str | None) -> str:
    """Only the owner's own translations (dicts marked manual) stay."""
    found = json.loads(texts or "{}")
    if not isinstance(found, dict):
        return "{}"
    kept = {k: v for k, v in found.items() if isinstance(v, dict) and v.get("manual")}
    return json.dumps(kept)


def _move(old_texts: tuple[str, ...], new_text: str, old_button: tuple, new_button: tuple) -> None:
    bind = op.get_bind()
    screen = bind.execute(
        sa.text("SELECT id, text, entities, texts FROM screens WHERE \"key\" = 'web_moved'")
    ).first()
    if screen is None:
        return
    if screen.text in old_texts and not json.loads(screen.entities or "[]"):
        bind.execute(
            sa.text("UPDATE screens SET text = :text, texts = :texts WHERE id = :id"),
            {"text": new_text, "texts": _own(screen.texts), "id": screen.id},
        )
    text, action, _ = old_button
    for row in bind.execute(
        sa.text("SELECT id, texts FROM buttons WHERE screen_id = :s AND text = :t AND action = :a"),
        {"s": screen.id, "t": text, "a": action},
    ).all():
        bind.execute(
            sa.text(
                "UPDATE buttons SET text = :t, action = :a, style = :st, texts = :x WHERE id = :id"
            ),
            {
                "t": new_button[0],
                "a": new_button[1],
                "st": new_button[2],
                "x": _own(row.texts),
                "id": row.id,
            },
        )


def upgrade() -> None:
    _move(OLD_TEXTS, NEW_TEXT, OLD_BUTTON, NEW_BUTTON)


def downgrade() -> None:
    _move((NEW_TEXT,), OLD_TEXTS[0], NEW_BUTTON, OLD_BUTTON)

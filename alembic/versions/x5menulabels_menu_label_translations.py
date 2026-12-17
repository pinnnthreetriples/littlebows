"""The keys of the main menu in every language mirror the Russian ones: the same icon first, short
natural words, sentence case («Play area» → «🎰 Game zone», «---» → «🌐 Sprache»).

REWRITES TRANSLATIONS OF FOUR MENU LABELS, ONLY WHERE NOBODY HAS TOUCHED THEM. A label of the «main»
screen is changed in one language only while its Russian text is still the one below and the stored
translation is still exactly the machine one listed here. A Russian label the owner changed, or a
translation the owner wrote or that was translated again, is left alone. The new labels are stored
as hand-made translations of that Russian text ({"text", "manual", "src"}), so «Перевести всё
заново» keeps them, and they give way by themselves once the owner changes the Russian label.
Running it again changes nothing; the downgrade puts the old labels back where the new ones are
still untouched.
"""

import hashlib
import json

from alembic import op
import sqlalchemy as sa

revision = "x5menulabels"
down_revision = "x5sitefunnel"
branch_labels = None
depends_on = None

# Russian label -> language -> (the stored machine translation, the new one).
LABELS: dict[str, dict[str, tuple[str, str]]] = {
    "🎰 Игровая зона": {
        "en": ("Play area", "🎰 Game zone"),
        "fr": ("🎰 Aire de jeux", "🎰 Zone de jeu"),
        "es": ("La zona de Juegos", "🎰 Zona de juegos"),
        "pt": ("Área de 🎰 jogo", "🎰 Área de jogos"),
        "pl": ("🎰 Plac zabaw", "🎰 Strefa gier"),
        "nl": ("🎰 Speelplaats", "🎰 Speelzone"),
        "ar": ("منطقة 🎰 اللعب", "🎰 منطقة الألعاب"),
    },
    "📁 Папка": {
        "en": ("Directory", "📁 Folder"),
        "de": ("Ordner", "📁 Ordner"),
        "fr": ("Dossier", "📁 Dossier"),
        "es": ("Carpeta", "📁 Carpeta"),
        "it": ("Cartella", "📁 Cartella"),
        "pt": ("Pasta", "📁 Pasta"),
        "pl": ("folder", "📁 Folder"),
        "nl": ("map", "📁 Map"),
        "uk": ("тека", "📁 Тека"),
        "tr": ("dizin", "📁 Klasör"),
        "ar": ("‮أضف مسارا…", "📁 مجلد"),
    },
    "👑 Тарифы": {
        "en": ("Prices ", "👑 Plans"),
        "de": ("Tarife", "👑 Tarife"),
        "fr": ("Tarifs", "👑 Tarifs"),
        "es": ("Tarifas", "👑 Tarifas"),
        "it": ("LISTINI", "👑 Tariffe"),
        "pl": ("Taryfy", "👑 Taryfy"),
        "nl": ("Tarieven", "👑 Tarieven"),
        "uk": ("Тарифи", "👑 Тарифи"),
        "tr": ("TARİFELER", "👑 Tarifeler"),
        "ar": ("الرسوم", "👑 الباقات"),
    },
    "🌐 Язык": {
        "en": ("Language -", "🌐 Language"),
        "de": ("---", "🌐 Sprache"),
        "fr": ("anglaise", "🌐 Langue"),
        "es": ("Idioma", "🌐 Idioma"),
        "it": ("Lingua", "🌐 Lingua"),
        "pt": ("Idioma", "🌐 Idioma"),
        "pl": ("język", "🌐 Język"),
        "nl": ("Language", "🌐 Taal"),
        "uk": ("Мова", "🌐 Мова"),
        "tr": ("Dil", "🌐 Dil"),
        "ar": ("اللغة", "🌐 اللغة"),
    },
}


def _hash(text: str) -> str:
    """Frozen copy of services/i18n.source_hash for a label: what a translation's "src" names."""
    raw = json.dumps([text, []], sort_keys=True, ensure_ascii=False)
    return hashlib.sha1(raw.encode(), usedforsecurity=False).hexdigest()[:12]


def _new(label: str, text: str) -> dict:
    return {"text": text, "manual": True, "src": _hash(label)}


def _swap(forward: bool) -> None:
    bind = op.get_bind()
    rows = bind.execute(
        sa.text(
            "SELECT b.id, b.text, b.texts FROM buttons b JOIN screens s ON s.id = b.screen_id "
            "WHERE s.\"key\" = 'main'"
        )
    ).all()
    for row in rows:
        langs = LABELS.get(row.text)
        texts = json.loads(row.texts or "{}")
        if not langs or not isinstance(texts, dict):
            continue
        changed = False
        for lang, (old, new) in langs.items():
            before, after = (old, _new(row.text, new)) if forward else (_new(row.text, new), old)
            if texts.get(lang) == before:
                texts[lang] = after
                changed = True
        if changed:
            bind.execute(
                sa.text("UPDATE buttons SET texts = :texts WHERE id = :id"),
                {"texts": json.dumps(texts), "id": row.id},
            )


def upgrade() -> None:
    _swap(forward=True)


def downgrade() -> None:
    _swap(forward=False)

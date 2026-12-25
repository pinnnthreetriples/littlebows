"""y4typograph: the default texts speak «ты», the game is «Колесо удачи» and the won video has its
own text, only where the default is untouched; the owner's own texts, names and labels stay."""

import asyncio
import importlib.util
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from types import ModuleType

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from shop_bot.services.i18n import catalog
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "y3spinsindex", "y4typograph"
MIGRATION = (
    ALEMBIC_INI.parent / "alembic" / "versions" / "y4typograph_ty_register_game_name_prize_text.py"
)
MANUAL = {"text": "Mein eigener Text", "entities": [], "manual": True}
SHIPPED = {"text": "Shipped old text", "entities": []}


def _module() -> ModuleType:
    spec = importlib.util.spec_from_file_location("typography_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


MODULE = _module()


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _screens(db: Path) -> dict[str, tuple[str, str, dict]]:
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute('SELECT "key", title, text, texts FROM screens').fetchall()
    return {key: (title, text, json.loads(texts)) for key, title, text, texts in rows}


def _buttons(db: Path) -> dict[str, tuple[str, dict]]:
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute("SELECT action, text, texts FROM buttons").fetchall()
    return {action: (text, json.loads(texts)) for action, text, texts in rows}


def _games(db: Path) -> list[tuple[str, str]]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute("SELECT kind, title FROM games ORDER BY id").fetchall()


def _old(key: str) -> str:
    return MODULE.TEXTS[key][0]


async def _db(tmp_path: Path, owner: bool = False) -> Path:
    """A base before the migration with the old defaults. `owner`: the owner has written his own
    text of the games screen, his own label of the archive button and his own name of the wheel."""
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    old = {key: _old(key) for key in MODULE.TEXTS}
    if owner:
        old["games"] = "Мой текст про игры"
    translations = {"games": {"en": SHIPPED, "de": MANUAL}, "videos": {"en": SHIPPED}}
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM screens")
        for key, text in old.items():
            texts = json.dumps(translations.get(key, {}))
            conn.execute(
                'INSERT INTO screens ("key", title, text, entities, texts) VALUES (?, ?, ?, ?, ?)',
                (key, "Колесо фортуны" if key == "wheel_spin" else "Экран", text, "[]", texts),
            )
        screen = conn.execute('SELECT id FROM screens WHERE "key" = ?', ("main",)).fetchone()[0]
        for pos, (action, label, _, shipped) in enumerate(MODULE.BUTTONS):
            label = "📂 Мой собственный архив" if owner and pos == 0 else label
            conn.execute(
                "INSERT INTO buttons (screen_id, row, pos, text, texts, action, visible) "
                "VALUES (?, 0, ?, ?, ?, ?, 1)",
                (
                    screen,
                    pos,
                    label,
                    json.dumps({"en": shipped["en"], "de": "Mein Archiv"}),
                    action,
                ),
            )
        title = "Мои Колёса" if owner else "Колесо фортуны"
        conn.execute("UPDATE games SET title = ? WHERE kind = 'wheel'", (title,))
    return db


# Texts a later migration changed again: z7langtext left the picker one line.
LATER = {
    "language": "🌐 Choose your language",
    # zb4movedvideo: the moved account calls to a free video instead of the web version.
    "web_moved": (
        "✅ Аккаунт с сайта перенесён в Telegram: покупки, попытки и призы теперь здесь.\n\n"
        "🎬 Видео можно получить бесплатно — жми кнопку ниже."
    ),
    # zp1nodice: the dice will not be made.
    "games": (
        "🎡 Колесо удачи\n\nКаждый день — одна бесплатная попытка, призы — видео из архива. "
        "Скоро — сапёр."
    ),
    # zo1gameprize: a video may be won in any game, not only on the wheel.
    "game_prize": "🎁 Видео твоё — приз из игры. Смотри:",
}
# Shipped no more: the Discord bot's wheel screen and its button went with the Discord bot.
GONE = {"wheel_spin", "sys:wheel"}


def test_the_frozen_texts_are_the_shipped_ones() -> None:
    for key, (_, new, reset) in MODULE.TEXTS.items():
        if key in GONE:
            continue
        assert seed_data.SCREENS[key]["text"] == LATER.get(key, new), key
        if reset:
            for lang in ("en", "uk", "ar"):
                assert catalog(lang)["screens"][key], (key, lang)
    for action, _, new, shipped in MODULE.BUTTONS:
        if action in GONE:
            continue
        labels = {b["text"] for s in seed_data.SCREENS.values() for r in s["rows"] for b in r}
        assert new in labels, action
        assert all(catalog(lang)["buttons"][new] for lang in shipped)
    assert ("wheel", MODULE.WHEEL[1]) in seed_data.GAMES


async def test_untouched_defaults_are_rewritten_and_stale_translations_go(tmp_path: Path) -> None:
    db = await _db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert _screens(db)["wheel_spin"][0] == "Колесо удачи"
    assert _buttons(db)["sys:wheel"][0] == "🎡 Колесо удачи"
    await asyncio.to_thread(_migrate, _url(db), "head")  # a second run changes nothing
    screens = _screens(db)
    for key, (_, new, _) in MODULE.TEXTS.items():
        if key not in GONE:  # zadiscorddrop took it
            assert screens[key][1] == LATER.get(key, new), key
    assert screens["games"][2] == {"de": MANUAL}  # the shipped old one is gone, the owner's stays
    assert screens["videos"][2] == {"en": SHIPPED}  # only the register changed: it stays
    assert screens["videos"][1] == "Какое видео хочешь?"
    assert screens["game_prize"][1] == LATER["game_prize"]
    buttons = _buttons(db)
    assert buttons["sys:archive"] == ("📂 Мой архив", {"de": "Mein Archiv"})
    assert buttons["sys:language"][0] == "🌐 Язык"
    assert ("wheel", "Колесо удачи") in _games(db)


async def test_what_the_owner_wrote_stays(tmp_path: Path) -> None:
    db = await _db(tmp_path, owner=True)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    screens = _screens(db)
    assert screens["games"][1:] == ("Мой текст про игры", {"en": SHIPPED, "de": MANUAL})
    assert _buttons(db)["sys:archive"][0] == "📂 Мой собственный архив"
    assert ("wheel", "Мои Колёса") in _games(db)
    assert screens["wheel_spin"][0] == "Колесо удачи"  # untouched, so it follows


async def test_downgrade_puts_the_old_texts_back(tmp_path: Path) -> None:
    db = await _db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    screens = _screens(db)
    for key in MODULE.TEXTS:
        assert screens[key][1] == _old(key), key
    assert _buttons(db)["sys:language"][0] == "🌐 EN / RU"
    assert ("wheel", "Колесо фортуны") in _games(db)

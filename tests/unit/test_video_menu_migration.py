"""u2videomenu: `videos` becomes the chooser, the old screen moves to `videos_regular` by id."""

import asyncio
import importlib.util
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.repos.uow import Uow
from shop_bot.services import seed_data
from shop_bot.services.screens import compose
from tests.unit.test_migrations import _migrate
from tests.unit.ty_history import before

BEFORE, REVISION = "u1screenmedia", "u2videomenu"
MIGRATION = ALEMBIC_INI.parent / "alembic" / "versions" / "u2videomenu_video_menu.py"
ICON = "5249324237650414347"
OLD_TEXT = "🎬 Купить видео\n\nВ нашем архиве 5000+ уникальных видео.\n\nВыберите количество:"
SOON_TEXT = "🎬 Купить видео\n\nСкоро будет! Видео пока готовятся — загляните позже."
KEYS = ("videos", "videos_regular", "premium_empty", "video_count", "videos_soon")
# The screens as the previous version seeded them: (id, key, title, text, buttons), a button is
# (text, action, style, icon).
FACTORY = (
    (
        1,
        "main",
        "Главное меню",
        "Добро пожаловать!",
        [("🎬 Купить видео", "sys:videos", "success", None)],
    ),
    (
        2,
        "videos",
        "Купить видео",
        OLD_TEXT,
        [
            ("Количество", "slot:video_options", None, None),
            ("✍️ Своё количество", "sys:video_custom", "success", None),
            ("⬅️ Назад", "screen:main", "danger", ICON),
        ],
    ),
    (
        3,
        "video_count",
        "Видео: своё количество",
        "✍️ Отправьте количество видео сообщением.",
        [("⬅️ Назад", "sys:videos", "danger", ICON)],
    ),
    (
        4,
        "videos_soon",
        "Видео: скоро будет",
        SOON_TEXT,
        [("⬅️ Назад", "screen:main", "danger", ICON)],
    ),
    (
        5,
        "notice",
        "Уведомление",
        "Новое видео!",
        [("🎬 Купить видео", "sys:videos", "success", None)],
    ),
)


def _module():
    spec = importlib.util.spec_from_file_location("video_menu_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    return config


async def _factory_db(tmp_path: Path, *, owner: bool = False, skip: tuple[str, ...] = ()) -> Path:
    """A database of the previous version; `owner` adds what the owner did to `videos`."""
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM buttons")
        conn.execute("DELETE FROM screens")
        for sid, key, title, text, buttons in FACTORY:
            if key in skip:
                continue
            conn.execute(
                "INSERT INTO screens (id, key, title, text, entities, texts) VALUES (?, ?, ?, ?, '[]', '{}')",
                (sid, key, title, text),
            )
            conn.executemany(
                "INSERT INTO buttons (screen_id, row, pos, text, action, style, icon_emoji_id, visible)"
                " VALUES (?, ?, 0, ?, ?, ?, ?, 1)",
                [(sid, row, *button) for row, button in enumerate(buttons)],
            )
        if owner:
            _owner_edits(conn)
    return db


def _owner_edits(conn: sqlite3.Connection) -> None:
    conn.execute(
        "UPDATE screens SET text = 'Мой текст', title = 'Мой заголовок', photo_file_id = 'FILE1',"
        ' entities = \'[{"type": "bold", "offset": 0, "length": 3}]\','
        ' texts = \'{"de": {"text": "Mein Text", "entities": []}}\' WHERE id = 2'
    )
    conn.executemany(
        "INSERT INTO screen_versions (screen_id, lang, text, entities) VALUES (2, 'ru', ?, '[]')",
        [("Старый текст",), ("Ещё старее",)],
    )
    conn.execute(
        "INSERT INTO buttons (screen_id, row, pos, text, action, visible)"
        " VALUES (2, 3, 0, 'Акции', 'screen:support', 1)"
    )
    conn.execute(  # the owner's own button home: it is not the back button, it stays
        "INSERT INTO buttons (screen_id, row, pos, text, action, visible)"
        " VALUES (2, 4, 0, '🏠 Домой', 'screen:main', 1)"
    )


def _rows(db: Path, sql: str, *args: object) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql, args).fetchall()


def _screen(db: Path, key: str) -> tuple | None:
    found = _rows(
        db,
        'SELECT id, title, text, entities, texts, photo_file_id FROM screens WHERE "key" = ?',
        key,
    )
    return found[0] if found else None


def _buttons(db: Path, key: str) -> list[tuple]:
    return _rows(
        db,
        "SELECT text, action, style, icon_emoji_id FROM buttons WHERE screen_id ="
        ' (SELECT id FROM screens WHERE "key" = ?) ORDER BY row, pos',
        key,
    )


def _seeded(key: str, frozen: bool = False) -> tuple[str, str, list[tuple]]:
    """The seed of `key`; `frozen`: in the words of the migrations before y4typograph."""
    spec = seed_data.SCREENS[key]
    shown = before if frozen else str
    buttons = [
        (shown(b["text"]), b["action"], b["style"], b.get("icon")) for r in spec["rows"] for b in r
    ]
    return spec["title"], shown(spec["text"]), buttons


def _seeded_then(key: str, frozen: bool = False) -> tuple[str, str, list[tuple]]:
    """The seed as it was at this migration: «🎞 Пробники» came later (v3samples adds it)."""
    title, text, buttons = _seeded(key, frozen)
    return title, text, [b for b in buttons if b[1] != "sys:samples"]


def _in_db(db: Path, key: str) -> tuple[str, str, list[tuple]]:
    found = _screen(db, key)
    assert found is not None, key
    return found[1], found[2], _buttons(db, key)


def test_the_migration_holds_the_seeded_values() -> None:
    module = _module()
    assert [module.CHOOSER[0], module.CHOOSER[1], list(module.CHOOSER[2])] == list(
        _seeded_then("videos", frozen=True)
    )
    assert [*module.PREMIUM_EMPTY[:2], list(module.PREMIUM_EMPTY[2])] == list(
        _seeded("premium_empty", frozen=True)
    )
    assert module.REGULAR_TITLE == seed_data.SCREENS["videos_regular"]["title"]
    assert module.OLD_TITLE == seed_data.SCREENS["videos"]["title"]
    for key, _before, after in module.RETARGETS:
        assert after in [action for _t, action, _s, _i in _seeded(key)[2]], key


async def test_a_factory_database_ends_up_as_a_fresh_one(tmp_path: Path, uow: Uow) -> None:
    db = await _factory_db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), "head")  # u8videocounts renews a text too
    for key in KEYS:
        screen = await uow.screens.get(key)
        assert screen is not None, key
        fresh = [(b.text, b.action, b.style, b.icon_emoji_id) for b in screen.buttons]
        assert _in_db(db, key) == (screen.title, screen.text, fresh), key


async def test_the_owners_edits_move_with_the_screen(tmp_path: Path) -> None:
    db = await _factory_db(tmp_path, owner=True)
    before = _screen(db, "videos")
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    moved = _screen(db, "videos_regular")
    assert moved == before  # same id, title, text, entities, translations, photo
    assert _rows(db, "SELECT COUNT(*) FROM screen_versions WHERE screen_id = 2") == [(2,)]
    assert _buttons(db, "videos_regular") == [
        ("Количество", "slot:video_options", None, None),
        ("✍️ Своё количество", "sys:video_custom", "success", None),
        ("⬅️ Назад", "sys:videos", "danger", ICON),
        ("Акции", "screen:support", None, None),
        ("🏠 Домой", "screen:main", None, None),
    ]
    chooser = _screen(db, "videos")
    assert chooser is not None and chooser[0] != 2 and chooser[4] == "{}"
    assert _in_db(db, "videos") == _seeded_then("videos", frozen=True)


async def test_the_untouched_title_follows_and_the_owners_back_button_stays(tmp_path: Path) -> None:
    db = await _factory_db(tmp_path)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "UPDATE buttons SET action = 'screen:support' WHERE action = 'screen:main' AND screen_id = 2"
        )
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    screen = _screen(db, "videos_regular")
    assert screen is not None and screen[0] == 2 and screen[1] == "Видео: обычное"
    assert _buttons(db, "videos_regular")[-1][1] == "screen:support"
    assert _buttons(db, "video_count")[0][1] == "sys:videos_regular"
    assert _buttons(db, "videos_soon")[0][1] == "sys:videos"


async def test_buttons_of_other_screens_keep_opening_the_videos_key(tmp_path: Path) -> None:
    db = await _factory_db(tmp_path, owner=True)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert _buttons(db, "main")[0][1] == _buttons(db, "notice")[0][1] == "sys:videos"
    engine = make_engine(_url(db))
    try:
        async with make_sessionmaker(engine)() as session:
            uow = Uow(session)
            opened = await compose(uow, "videos")  # what sys:videos shows
            regular = await compose(uow, "videos_regular")
    finally:
        await engine.dispose()
    assert [b.text for r in opened.rows for b in r] == ["Обычное видео", "Премиум видео", "⬅️ Назад"]
    assert regular.text == "Мой текст" and regular.entities[0].type == "bold"


async def test_a_second_run_changes_nothing(tmp_path: Path) -> None:
    db = await _factory_db(tmp_path, owner=True)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    snapshot = {key: (_screen(db, key), _buttons(db, key)) for key in KEYS}
    await asyncio.to_thread(command.stamp, _config(db), BEFORE)
    await asyncio.to_thread(_migrate, _url(db), REVISION)  # the migration body runs again
    assert snapshot == {key: (_screen(db, key), _buttons(db, key)) for key in KEYS}
    assert _rows(
        db, "SELECT COUNT(*) FROM screens WHERE \"key\" IN ('videos', 'premium_empty')"
    ) == [(2,)]


async def test_downgrade_puts_the_old_screen_back_with_the_owners_edits(tmp_path: Path) -> None:
    db = await _factory_db(tmp_path, owner=True)
    before = {key: (_screen(db, key), _buttons(db, key)) for key in KEYS}
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    await asyncio.to_thread(command.downgrade, _config(db), "-1")
    assert {key: (_screen(db, key), _buttons(db, key)) for key in KEYS} == before
    assert _rows(db, "SELECT COUNT(*) FROM screen_versions WHERE screen_id = 2") == [(2,)]
    await asyncio.to_thread(_migrate, _url(db), REVISION)  # and up again
    assert _screen(db, "videos_regular") is not None and _screen(db, "premium_empty") is not None


async def test_a_database_without_the_old_screen_gets_the_chooser_and_loses_it_again(
    tmp_path: Path,
) -> None:
    db = await _factory_db(tmp_path, skip=("videos",))
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert _screen(db, "videos_regular") is None  # the start-up seed makes it
    assert _in_db(db, "videos") == _seeded_then("videos", frozen=True)
    assert _screen(db, "premium_empty") is not None
    await asyncio.to_thread(command.downgrade, _config(db), "-1")
    assert _screen(db, "videos") is None and _screen(db, "premium_empty") is None


@pytest.mark.parametrize("walk", ["up", "down"])
async def test_a_fresh_database_is_left_to_the_seed(tmp_path: Path, walk: str) -> None:
    db = tmp_path / "fresh.db"
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert [key for key in KEYS if _screen(db, key)] == []  # no `main` yet: nothing to move
    if walk == "down":
        await asyncio.to_thread(command.downgrade, _config(db), "-1")
        assert [key for key in KEYS if _screen(db, key)] == []

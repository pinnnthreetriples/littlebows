"""One list of settings (repos/settings_list.py) for everything that names one: the code that reads
and writes them, the backup, the admins' journal and what only the main admin changes.

A name is read out of the source: a text, a constant or a tuple of them. A name put together while
the bot runs is in `RUNTIME`, with the names it takes."""

import ast
import importlib
import re
import sqlite3
from collections.abc import Iterable, Iterator, Mapping
from contextlib import closing
from functools import cache
from pathlib import Path
from typing import Any

import pytest

from shop_bot.handlers.admin import games, stats_picture, video_counts, video_prices
from shop_bot.handlers.admin import reels as reels_panel
from shop_bot.handlers.admin import settings as settings_panel
from shop_bot.repos import video_channel_sources
from shop_bot.repos.settings_list import ID_FOLLOWS, KNOWN, SECRETS, known
from shop_bot.services import backup, checkout, looks, main_only, newbie_pings, sample_intake
from shop_bot.services import seed_data as seeds
from shop_bot.services.admin_journal_words import HIDDEN, SETTINGS, SILENT
from shop_bot.services.games import gifts, limits, new_game
from shop_bot.services.games.reels import editor as reels
from shop_bot.services.games.reels import limits as reel_limits
from shop_bot.services.games.reels import table as reels_table
from shop_bot.services.games.reels import terms
from shop_bot.services.i18n import edit_lang_key

SRC = Path(__file__).resolve().parents[2] / "src" / "shop_bot"
METHODS = {"get", "get_int", "get_bool", "set", "many"}  # of SettingsRepo
OWN = "repos.settings"  # it is given every name

EDIT_MODE, EDIT_LANG = "edit_mode:0", edit_lang_key(0)
PINGS = [newbie_pings.switch_key(kind.key) for kind in newbie_pings.KINDS]
CHANNELS = video_channel_sources.KEYS
OPTIONS = [option.key for option in settings_panel.OPTIONS]
STYLES, ICONS, TEXTS = (
    [key_of(look) for look in looks.LOOKS]
    for key_of in (looks.style_key, looks.icon_key, looks.text_key)
)
# (the module, what stands in the name's place) -> the names it takes
RUNTIME: dict[tuple[str, str], Iterable[str]] = {
    ("handlers.admin.games", "key"): games.SWITCHES.values(),
    ("handlers.admin.looks", "style_key(key)"): STYLES,
    ("handlers.admin.looks", "icon_key(key)"): ICONS,
    ("handlers.admin.looks", "text_key(key)"): TEXTS,
    ("handlers.admin.notice_pings", "switch_key(kind)"): PINGS,
    ("handlers.admin.notice_pings", "switch_key(kind.key)"): PINGS,
    ("handlers.admin.reels", "key"): reels_panel.SETTINGS,
    ("handlers.admin.reels_edit", "data.value"): reels_panel.SETTINGS,
    ("handlers.admin.screens", "key"): [EDIT_MODE],
    ("handlers.admin.screens", "edit_lang_key(ctx.user_id)"): [EDIT_LANG],
    ("handlers.admin.settings", "option.key"): OPTIONS,
    ("handlers.admin.stats_picture", "key"): [stats_picture.TEXT_ONLY.format(0)],
    ("handlers.admin.video_channels", "key"): CHANNELS,
    ("handlers.admin.video_channels", "other"): CHANNELS,
    ("handlers.admin.video_counts", "TARGETS[name]"): video_counts.TARGETS.values(),
    ("handlers.admin.video_prices", "key"): video_prices.ASKS,
    ("handlers.channel", "key"): ["premium_conflict_0"],
    ("handlers.user.language", "edit_lang_key(ctx.user_id)"): [EDIT_LANG],
    ("middlewares.context", "[mode, edit_lang]"): [EDIT_MODE, EDIT_LANG],
    ("repos.video_channels", "key"): CHANNELS,
    ("repos.video_channels", "other"): CHANNELS,
    ("services.checkout", "METHODS[method][0]"): [key for key, _ in checkout.METHODS.values()],
    ("services.games.limits", "key"): limits.KEYS.values(),
    ("services.games.limits", "KEYS[field]"): limits.KEYS.values(),
    ("services.games.reels.editor", "key"): reels.SETTINGS,
    ("services.games.reels.page", "key"): reels_table.KEYS,
    ("services.games.reels.table", "key"): reels_table.KEYS,
    ("services.games.reels.limits", "key"): reel_limits.KEYS.values(),
    ("services.games.reels.terms", "key"): terms.CHECKED,
    ("services.games.reels.spin", "switches"): [new_game.SWITCH, terms.SWITCH],
    ("services.games.room_editor", "key"): gifts.SETTINGS,
    ("services.looks", "key_of(look)"): [*STYLES, *ICONS],
    ("services.looks", "key_of(FALLBACK[look])"): [*STYLES, *ICONS],
    ("services.looks", "text_key(look)"): TEXTS,
    ("services.newbie_pings", "switch_key(kind.key)"): PINGS,
    ("services.sample_intake", "_key(user_id)"): [sample_intake._key(0)],  # noqa: SLF001 - its name
    ("services.seed", "key"): [seeds.DAY_VISITS_SINCE, seeds.NEWBIE_PINGS_SINCE],
}
# Hidden in the journal though a copy of the database keeps them: why.
HIDDEN_BUT_KEPT = {
    "mailru_login": "somebody's address, of no use without the password (test_cloud_account.py)",
    "bot_description": "a long text that everybody reads in the bot's profile",
    "bot_short_description": "the same",
}

Use = tuple[int, str, tuple[str, ...] | None]  # the line, its text, the names; None: RUNTIME's


def _last(node: ast.AST | None) -> str:
    """The last name of `uow.settings`, `settings` or `SettingsRepo(session)`."""
    node = node.func if isinstance(node, ast.Call) else node
    return getattr(node, "attr", "") or getattr(node, "id", "")


def _named_by(node: ast.AST) -> ast.expr | None:
    """What stands in the place of a setting's name, or of several, when `node` uses one."""
    if isinstance(node, ast.Subscript):
        return node.slice if _last(node.value) == "DEFAULTS" else None
    if isinstance(node, ast.Compare):
        return node.comparators[0] if ast.unparse(node.left) == "Setting.key" else None
    if not isinstance(node, ast.Call):
        return None
    if _last(node) == "Setting":
        return next((word.value for word in node.keywords if word.arg == "key"), node)
    owner = node.func.value if isinstance(node.func, ast.Attribute) else None
    first = node.args[0] if node.args else node
    if _last(node) == "get" and _last(first) == "Setting":  # session.get(Setting, name)
        return node.args[1]
    ours = _last(node) in METHODS and _last(owner) in ("settings", "SettingsRepo")
    column = owner is not None and ast.unparse(owner) == "Setting.key"  # .in_(names)
    return first if ours or column or _last(node) == "int_of" else None


def _value(node: ast.expr, scope: Mapping[str, Any]) -> Any:
    """What a constant of the module holds; LookupError: known only while the bot runs."""
    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.JoinedStr):
        return "".join(str(p.value) if isinstance(p, ast.Constant) else "0" for p in node.values)
    if isinstance(node, ast.Name):
        return scope[node.id]
    if isinstance(node, ast.Attribute):
        return vars(_value(node.value, scope))[node.attr]
    if isinstance(node, ast.Subscript):
        return _value(node.value, scope)[_value(node.slice, scope)]
    if isinstance(node, ast.Tuple | ast.List | ast.Set):
        return tuple(_value(item, scope) for item in node.elts)
    raise LookupError(ast.unparse(node))


def uses(source: str, scope: Mapping[str, Any]) -> Iterator[Use]:
    for node in ast.walk(ast.parse(source)):
        if (named := _named_by(node)) is None:
            continue
        try:
            value = _value(named, scope)
        except LookupError:
            yield named.lineno, ast.unparse(named), None
        else:
            names = (value,) if isinstance(value, str) else tuple(value)
            yield named.lineno, ast.unparse(named), names


@cache
def _all_uses() -> tuple[tuple[str, Use], ...]:
    found = []
    for path in sorted(SRC.rglob("*.py")):
        module = ".".join(path.relative_to(SRC).with_suffix("").parts)
        source = path.read_text(encoding="utf-8")
        if module != OWN and "etting" in source:  # a user of the settings imports or names them
            scope = vars(importlib.import_module(f"shop_bot.{module.removesuffix('.__init__')}"))
            found += [(module, use) for use in uses(source, scope)]
    return tuple(found)


def _where(module: str, line: int) -> str:
    return f"src/shop_bot/{module.replace('.', '/')}.py:{line}"


def _names() -> Iterator[tuple[str, str]]:
    """(where, the setting's name) of every use."""
    for module, (line, text, names) in _all_uses():
        for name in names if names is not None else RUNTIME.get((module, text), ()):
            yield _where(module, line), name


def test_every_name_the_code_uses_is_in_the_list() -> None:
    wrong = [
        f"{where}: настройки «{name}» нет в repos/settings_list.py: опечатка или новая, тогда впишите"
        for where, name in _names()
        if known(name) is None
    ]
    assert not wrong, "\n".join(wrong)


def test_every_name_made_at_run_time_is_told_here() -> None:
    made = {
        (module, text): _where(module, line) for module, (line, text, n) in _all_uses() if n is None
    }
    wrong = [
        f"{made[use]}: впишите имена, которые принимает {use[1]}, в RUNTIME"
        for use in made.keys() - RUNTIME.keys()
    ]
    wrong += [
        f"{use} больше нет в коде: уберите из RUNTIME" for use in RUNTIME.keys() - made.keys()
    ]
    assert not wrong, "\n".join(wrong)


def test_every_name_in_the_list_is_used() -> None:
    used = {known(name) for _, name in _names()}
    dead = [line.name for line in KNOWN if line not in used]
    assert not dead, f"никто не читает и не пишет: {', '.join(dead)}"


def test_the_journal_and_the_main_admins_table_name_settings_of_the_list() -> None:
    assert [name for name in (*SETTINGS, *SILENT, *main_only.SETTINGS) if known(name) is None] == []


def test_nothing_but_a_secret_is_hidden_in_the_journal_without_a_reason() -> None:
    hidden = {name for name, (_, show) in SETTINGS.items() if show is HIDDEN}
    assert hidden - set(SECRETS) == HIDDEN_BUT_KEPT.keys()


def test_a_name_that_sounds_like_a_secret_is_marked_as_one() -> None:
    sounds = {k.name for k in KNOWN if re.search("token|password|secret|login|key", k.name)}
    assert sounds - set(SECRETS) == {"mailru_login"}  # HIDDEN_BUT_KEPT says why


def test_a_copy_of_the_database_has_every_setting_but_the_secrets(tmp_path: Path) -> None:
    path, copy = tmp_path / "bot.db", tmp_path / "copy.db"
    names = [f"{k.name}7" if k.name.endswith(ID_FOLLOWS) else k.name for k in KNOWN]
    with closing(sqlite3.connect(path)) as conn:
        conn.execute("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)")
        conn.executemany("INSERT INTO settings VALUES (?, 'x')", [(name,) for name in names])
        conn.commit()
    copy.write_bytes(backup._snapshot(path))  # noqa: SLF001 - what build_archive zips
    with closing(sqlite3.connect(copy)) as conn:
        left = {name for (name,) in conn.execute("SELECT key FROM settings")}
    assert set(names) - left == {line.name for line in KNOWN if line.secret} != set()


@pytest.mark.parametrize(
    "source",
    [
        "uow.settings.get('typo')",
        "await ctx.uow.settings.get_int('typo', fresh=True)",
        "settings.get_bool('typo')",
        "SettingsRepo(session).set('typo', '1')",
        "uow.settings.many(['typo'])",
        "uow.settings.many(NAMES)",
        "uow.settings.get(NAME)",
        "uow.settings.get(module.NAME)",
        "uow.settings.get(TABLE['a'])",
        "int_of(NAME, cfg[NAME])",
        "DEFAULTS[NAME]",
        "Setting(key='typo', value='1')",
        "session.get(Setting, NAME)",
        "select(Setting).where(Setting.key == NAME)",
        "select(Setting).where(Setting.key.in_((NAME,)))",
    ],
)
def test_a_name_is_seen_in_every_way_to_write_it(source: str) -> None:
    scope: dict[str, Any] = {"NAME": "typo", "NAMES": ("typo",), "TABLE": {"a": "typo"}}
    scope["module"] = type("module", (), {"NAME": "typo"})
    assert [names for _, _, names in uses(source, scope)] == [("typo",)]


@pytest.mark.parametrize("name", ["key", "option.key", "switch_key(kind)", "KEYS[field]"])
def test_a_name_made_at_run_time_is_asked_about(name: str) -> None:
    assert [use[1:] for use in uses(f"uow.settings.get({name})", {"KEYS": {}})] == [(name, None)]

"""What a player's Mini App loads says nothing about the hidden limits of the free game.

app.js loads the owner's editor (editor.js) only with import() when the state says the user is an
admin, and api.js loads the mock server (mock.js) only with import() in mock mode. Every other file
statically reachable from app.js is what every player downloads: none of it may name the limits."""

import re
from pathlib import Path

from shop_bot.webapp import owner_js, static_files

JS = Path(__file__).resolve().parents[2] / "src" / "shop_bot" / "webapp" / "static" / "js"
STATIC_IMPORT = re.compile(r"""^\s*(?:import|export)\b[^;'"()]*?from\s*['"]([^'"]+)['"]""", re.M)
BARE_IMPORT = re.compile(r"""^\s*import\s*['"]([^'"]+)['"]""", re.M)
# only the editor (or the owner's ✏️ of «Пробники») imports them
OWNER_ONLY = {
    "editor.js",
    "sheet.js",
    "scenarios.js",
    "samples-edit.js",
    "room-editor.js",
    "mock.js",
}
SECRETS = ("Скрытые лимиты", "week_video_cap", "day_bonus_cap", "week_video_budget")


def _player_files() -> set[Path]:
    """app.js and every local module it imports statically, transitively."""
    seen: set[Path] = set()
    todo = [JS / "app.js"]
    while todo:
        path = todo.pop().resolve()
        if path in seen:
            continue
        seen.add(path)
        text = path.read_text(encoding="utf-8")
        for spec in STATIC_IMPORT.findall(text) + BARE_IMPORT.findall(text):
            if spec.startswith("."):
                todo.append(path.parent / spec)
    return seen


def test_the_owner_files_are_not_loaded_for_a_player() -> None:
    names = {path.name for path in _player_files()}
    assert {"app.js", "api.js", "ui.js", "wheel.js"} <= names  # the walk follows the imports
    assert not names & OWNER_ONLY, f"loaded statically for every player: {names & OWNER_ONLY}"


def test_the_editor_and_the_mock_load_on_demand() -> None:
    app = (JS / "app.js").read_text(encoding="utf-8")
    api = (JS / "api.js").read_text(encoding="utf-8")
    assert "import('./editor.js')" in app and "if (!S.admin) return;" in app
    assert "import('./mock.js')" in api


def test_the_owner_files_are_not_served_publicly() -> None:
    """The bot's server keeps them out of the public files: editor.js and sheet.js go to admins
    only (webapp/owner_js.py), mock.js is for the local preview only."""
    assert {name.removeprefix("js/") for name in static_files.PRIVATE} == OWNER_ONLY
    assert set(owner_js.FILES) == OWNER_ONLY - {"mock.js"}


def test_no_player_file_names_the_hidden_limits() -> None:
    found = [
        f"{path.name}: {word}"
        for path in sorted(_player_files())
        for word in SECRETS
        if word in path.read_text(encoding="utf-8")
    ]
    assert not found, f"the players' Mini App must not show the hidden limits: {found}"


def test_no_shipped_file_tells_that_players_do_not_see_the_limits() -> None:
    """Owner-only files are not public, yet an admin's browser holds them: neutral words only."""
    phrase = re.compile(r"игроки\s+их\s+не\s+видят|Скрытые лимиты", re.I)
    found = [p.name for p in JS.rglob("*.js") if phrase.search(p.read_text(encoding="utf-8"))]
    assert not found, found

"""The Mini App's look is one design system: see src/shop_bot/webapp/DESIGN.md.

A native <select> opens the system's grey menu, which does not match the app. A list to pick from
is a dropdown made by js/select.js (`.sel` in components.css)."""

import re
from pathlib import Path

WEBAPP = Path(__file__).resolve().parents[2] / "src" / "shop_bot" / "webapp"
NATIVE_SELECT = re.compile(r"<select\b|createElement\(\s*['\"]select['\"]")


def _sources() -> list[Path]:
    static = WEBAPP / "static"
    return [
        path
        for path in [*(static / "js").rglob("*.js"), static / "index.html"]
        if "vendor" not in path.parts
    ]


def test_no_native_select_in_the_mini_app() -> None:
    found = [
        path.name for path in _sources() if NATIVE_SELECT.search(path.read_text(encoding="utf-8"))
    ]
    assert not found, (
        f"DESIGN.md, «Dropdown»: use mountSelect() from js/select.js, not <select>: {found}"
    )


def test_the_dropdown_component_is_documented_and_styled() -> None:
    design = (WEBAPP / "DESIGN.md").read_text(encoding="utf-8")
    css = (WEBAPP / "static" / "css" / "components.css").read_text(encoding="utf-8")
    assert "mountSelect" in design and "js/select.js" in design
    assert all(f".{name}" in css for name in ("sel", "sel-btn", "sel-list", "sel-o"))


def test_the_room_wheel_editor_is_built_from_the_components() -> None:
    """«Колесо комнаты» (js/room-editor.js) sits in the owner's editor next to the prizes and uses
    the editor's card, fields and button: no style of its own."""
    js = WEBAPP / "static" / "js"
    room = (js / "room-editor.js").read_text(encoding="utf-8")
    editor = (js / "editor.js").read_text(encoding="utf-8")
    assert "from './room-editor.js'" in editor and 'id="room"' in editor
    assert all(part in room for part in ('class="fld"', 'class="two"', "btn btn-secondary"))
    assert "style=" not in room and "<style" not in room
    assert "api.admin.saveRoom(" in room and "fetch(" not in room  # through api.js, as the rest

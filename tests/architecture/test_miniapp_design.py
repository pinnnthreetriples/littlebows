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

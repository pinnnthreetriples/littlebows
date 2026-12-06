"""The player's wheel is a big arc (js/games/wheel-arc.js); the owner's editor keeps the full
circle (js/games/wheel.js). The arc is drawn from baked layers: no shadow blur per frame, and no
frame loop of its own (the shared scheduler draws on demand): see "Motion" in DESIGN.md."""

import re

from tests.architecture.test_miniapp_player_js import JS

ARC = (JS / "games" / "wheel-arc.js").read_text(encoding="utf-8")
FUNCTION = re.compile(r"^(?:export )?function (\w+)", re.M)


def test_the_player_gets_the_arc_and_the_editor_the_circle() -> None:
    app = (JS / "app.js").read_text(encoding="utf-8")
    editor = (JS / "editor.js").read_text(encoding="utf-8")
    assert "import * as wheel from './games/wheel-arc.js';" in app
    assert "games/wheel.js" not in app
    assert "./games/wheel.js" in editor and "wheel-arc" not in editor


def test_the_arc_module_is_preloaded() -> None:
    index = (JS.parent / "index.html").read_text(encoding="utf-8")
    assert '<link rel="modulepreload" href="js/games/wheel-arc.js">' in index


def test_the_arc_blurs_shadows_only_while_baking() -> None:
    """A shadow blur costs per pixel, so it belongs to the functions that bake a layer once."""
    starts = [(m.start(), m.group(1)) for m in FUNCTION.finditer(ARC)]
    found = [m.start() for m in re.finditer(r"shadowBlur", ARC)]
    assert found, "no shadowBlur found: the check is broken"
    for at in found:
        name = [n for s, n in starts if s < at][-1]
        assert name.startswith("bake"), f"shadowBlur in {name}(): bake it into a layer instead"


def test_the_arc_draws_through_the_scheduler_only() -> None:
    assert "scheduler(" in ARC
    assert "onFrame" not in ARC
    assert "requestAnimationFrame" not in ARC
    assert "setInterval" not in ARC


def _body(name: str) -> str:
    start = ARC.index(f"function {name}(")
    match = re.search(r"\n(?:export )?function ", ARC[start + 1 :])
    return ARC[start : start + 1 + match.start()] if match else ARC[start:]


def test_a_frame_only_uses_what_was_baked() -> None:
    """Gradients, text and canvases are made when the layers are baked, never per frame: a frame
    fills wedges with the cached gradients and blits the baked labels, rim and bulbs."""
    made = re.compile(
        r"createRadialGradient|createLinearGradient|createElement|offscreen\(|measureText"
        r"|fillText|strokeText|new Path2D|getContext"
    )
    for name in ("drawFrame", "drawSectors", "drawHighlight", "turn", "wedge"):
        assert not made.search(_body(name)), f"{name}() makes something per frame: bake it"
    assert "fillStyle = fill" in _body("drawSectors") and "L.labels" in _body("drawSectors")


def test_the_stage_is_as_high_while_idle_as_after_the_press() -> None:
    """The idle button leaves the flow, so the wheel's stage keeps its 56px (the arc is not baked
    again under a spinning wheel); a spin also holds a new size back."""
    css = (JS.parent / "css" / "components.css").read_text(encoding="utf-8")
    height = re.search(r"#cta\{min-height:(\d+)px\}", css)
    assert height
    assert f".gw.idle:has(.wb.arc){{padding-bottom:{height.group(1)}px}}" in css
    assert "W.mode !== 1" in ARC
    assert "size.check()" in ARC

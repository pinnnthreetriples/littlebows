"""The Mini App draws nothing when nothing happens: see "Motion" in src/shop_bot/webapp/DESIGN.md.

Infinite decorative animations stay on the compositor (transform / opacity only), pause under an
overlay, and are switched off for reduced motion; canvases draw on demand."""

import re
from pathlib import Path

STATIC = Path(__file__).resolve().parents[2] / "src" / "shop_bot" / "webapp" / "static"
CSS = (STATIC / "css" / "components.css").read_text(encoding="utf-8")
COMPOSITOR = {"transform", "opacity"}
RULE = re.compile(r"([^{}@]+)\{([^{}]*)\}")
KEYFRAMES = re.compile(r"@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}")


def _keyframe_properties() -> dict[str, set[str]]:
    result: dict[str, set[str]] = {}
    for name, body in KEYFRAMES.findall(CSS):
        declarations = " ".join(re.findall(r"\{([^{}]*)\}", body))
        result[name] = {d.split(":")[0].strip() for d in declarations.split(";") if ":" in d}
    return result


def _infinite_rules() -> list[tuple[str, str, str]]:
    """(selector, animation name, declarations) of every rule with an infinite animation."""
    plain = KEYFRAMES.sub("", CSS)
    found = []
    for selector, body in RULE.findall(plain):
        for match in re.finditer(r"animation:([^;]*)", body):
            value = match.group(1)
            if "infinite" in value:
                name = next(
                    word
                    for word in re.split(r"\s+", value.strip())
                    if re.match(r"^[a-z][\w-]*$", word)
                    and word not in {"infinite", "linear"}
                    and not word.startswith(("ease", "var"))
                )
                found.append((selector.strip(), name, body))
    return found


def test_infinite_animations_use_the_compositor_only() -> None:
    keyframes = _keyframe_properties()
    rules = _infinite_rules()
    assert rules, "no infinite animation found: the parser is broken"
    bad = {
        (selector, name): sorted(keyframes[name] - COMPOSITOR)
        for selector, name, _ in rules
        if keyframes[name] - COMPOSITOR
    }
    assert not bad, (
        f"DESIGN.md, «Motion»: infinite animations may animate only transform/opacity: {bad}"
    )


def test_an_infinite_animation_never_sits_on_a_filtered_element() -> None:
    bad = [sel for sel, _, body in _infinite_rules() if re.search(r"(^|;)\s*filter:", body)]
    assert not bad, f"DESIGN.md, «Motion»: move filter off the animated element: {bad}"


def test_reduced_motion_switches_every_animation_off() -> None:
    block = CSS[CSS.index("@media (prefers-reduced-motion:reduce)") :]
    for selector in ("#app *", "#app *::before", "#app *::after", "#layer *", "#layer *::before"):
        assert selector in block, selector
    assert re.search(r"animation:none", block)


def test_animations_pause_under_an_overlay() -> None:
    assert re.search(r"\.ovl #app \*[^{]*\{animation-play-state:paused\}", CSS)
    modals = (STATIC / "js" / "modals.js").read_text(encoding="utf-8")
    assert modals.count("setCovered(true)") == modals.count("setCovered(false)") == 2


def test_the_starfield_is_not_drawn_per_frame() -> None:
    fx = (STATIC / "js" / "fx.js").read_text(encoding="utf-8")
    draw = fx.index("bx.arc(")
    assert "onFrame(" not in fx[fx.rindex("function ", 0, draw) : draw]
    assert not re.search(r"onFrame\(\s*(?:t\s*=>|\(t\)\s*=>)", fx)


def test_screens_and_sheets_take_the_motion_tokens() -> None:
    tokens = (STATIC / "css" / "tokens.css").read_text(encoding="utf-8")
    for token in ("--dur-fast", "--dur-base", "--dur-slow", "--lift"):
        assert f"{token}:" in tokens, token
    assert re.search(r"prefers-reduced-motion:reduce\)\{:root\{[^}]*--lift:0px", tokens)
    js = STATIC / "js"
    show = (js / "app.js").read_text(encoding="utf-8")
    show = show[show.index("function show(") : show.index("const openGame")]
    assert "DUR.fast" in show and "DUR.base" in show
    for name in ("sheet.js", "samples.js", "samples-edit.js", "modals.js"):
        text = (js / name).read_text(encoding="utf-8")
        assert "sheetIn(" in text and "sheetOut(" in text, f"{name}: sheets use sheetIn/sheetOut"


def test_a_tap_never_waits_for_its_press_animation() -> None:
    app = (STATIC / "js" / "app.js").read_text(encoding="utf-8")
    assert not re.search(r"setTimeout\(\(\) => (openGame|show)\(", app)

"""The web chat's motion: one set of tokens, compositor-only keyframes, nothing moves on a reload.

The page's transitions take their durations and easing from chat.css's tokens (motion.js reads
them too). Live changes animate; the chat put back from the last visit appears with one fade only:
motion is switched on in reveal(), after the veil is lifted."""

import re
from pathlib import Path

STATIC = Path(__file__).resolve().parents[2] / "src" / "shop_bot" / "webchat" / "static"
CSS = (STATIC / "chat.css").read_text(encoding="utf-8")
TOKENS = ("--ease-out", "--ease-in", "--dur-fast", "--dur-base", "--dur-slow", "--lift", "--shrink")
KEYFRAMES = re.compile(r"@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}")
IMPORT = re.compile(r"""^import\s[^;]*?from\s+"\./([\w-]+\.js)";""", re.M)


def test_the_motion_tokens_are_defined_once_and_reduced_motion_only_fades() -> None:
    for token in TOKENS:
        assert len(re.findall(rf"{token}:", CSS)) <= 2, token  # :root, and the reduced override
        assert f"var({token})" in CSS, f"{token} is never used"
    reduced = re.search(r"@media \(prefers-reduced-motion: reduce\) \{\s*:root \{([^}]*)\}", CSS)
    assert reduced, "reduced motion overrides the tokens"
    assert "--lift: 0px" in reduced.group(1) and "--shrink: 1" in reduced.group(1)


def test_no_blanket_reduced_motion_rule() -> None:
    assert "0.01ms" not in CSS, "reduced motion is handled per case, through the tokens"


def test_keyframes_animate_only_on_the_compositor() -> None:
    found = KEYFRAMES.findall(CSS)
    assert {"rise", "leave", "fade", "fade-out"} <= {name for name, _ in found}
    for name, body in found:
        declarations = " ".join(re.findall(r"\{([^{}]*)\}", body))
        properties = {d.split(":")[0].strip() for d in declarations.split(";") if ":" in d}
        assert properties <= {"transform", "opacity"}, f"@keyframes {name}: {properties}"


def test_motion_starts_only_once_the_chat_is_shown() -> None:
    chat = (STATIC / "chat.js").read_text(encoding="utf-8")
    reveal = chat[chat.index("async function reveal()") :]
    reveal = reveal[: reveal.index("\n}\n")]
    assert chat.count("motion.on = true") == 1
    assert reveal.index('app.classList.remove("veiled")') < reveal.index("motion.on = true")


def test_every_module_is_preloaded() -> None:
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    for script in STATIC.glob("*.js"):
        for module in IMPORT.findall(script.read_text(encoding="utf-8")):
            assert f'href="{{{{v}}}}{module}"' in html, f"index.html: modulepreload {module}"


def test_the_header_and_the_composer_stay_live_during_a_transition() -> None:
    # A named element takes no pointer while a view transition plays: the composer and the
    # header are never named, the document-wide transition is clipped to the feed instead.
    named = re.findall(r"([^{}]*)\{[^{}]*view-transition-name:\s*(?!none)[^;}]+", CSS)
    assert not [s for s in named if ".composer" in s or ".top" in s], named
    assert "html.vt-doc::view-transition { clip-path: var(--vt-clip" in CSS


def test_a_tap_ends_the_playing_transition() -> None:
    motion = (STATIC / "motion.js").read_text(encoding="utf-8")
    assert re.search(r'addEventListener\("pointerdown",[^}]*skipTransition\(\)', motion, re.S)

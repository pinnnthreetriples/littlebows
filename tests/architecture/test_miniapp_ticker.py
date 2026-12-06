"""The line of the latest wins scrolls with reduced motion too.

Telegram Desktop on a PC with the system's animations off reports `prefers-reduced-motion: reduce`,
and the reduced-motion rule stops every CSS animation: the scrolling line stood still on its first
words. The owner wants the line to run for everyone, so the reduced-motion block gives `.tk` its
animation back — in longhands, so the rule that pauses everything under an overlay still holds."""

import re
from pathlib import Path

STATIC = Path(__file__).resolve().parents[2] / "src" / "shop_bot" / "webapp" / "static"
TICKER = (STATIC / "js" / "ticker.js").read_text(encoding="utf-8")
CSS = (STATIC / "css" / "components.css").read_text(encoding="utf-8")


def _reduced() -> str:
    found = re.search(r"@media \(prefers-reduced-motion:reduce\)\{(.*?)\n\}", CSS, re.S)
    assert found
    return found.group(1)


def test_the_line_scrolls_with_reduced_motion() -> None:
    block = _reduced()
    blanket = block.index("#app *,")
    rule = re.search(r"#app \.tk\{([^}]*)\}", block)
    assert rule and rule.start() > blanket  # after the rule that stops every animation
    body = rule.group(1)
    assert "animation-name:mq" in body and "animation-iteration-count:infinite" in body
    # the shorthand would reset animation-play-state and run the line under an overlay
    assert "animation:" not in body and "play-state" not in body


def test_the_line_is_one_and_the_same_for_everyone() -> None:
    assert "RM" not in TICKER and "setInterval(" not in TICKER
    assert "@keyframes mq{to{transform:translateX(-50%)}}" in CSS

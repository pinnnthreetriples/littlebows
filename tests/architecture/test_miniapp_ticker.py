"""The line of the latest wins works with reduced motion too.

Telegram Desktop on a PC with the system's animations off reports `prefers-reduced-motion: reduce`,
and the reduced-motion rule stops every CSS animation: the scrolling line stood still on its first
words. With reduced motion js/ticker.js shows the wins one at a time instead, each fading in (an opacity
transition, no movement), and the next one comes by a timer that waits while the page is hidden or
covered."""

import re
from pathlib import Path

STATIC = Path(__file__).resolve().parents[2] / "src" / "shop_bot" / "webapp" / "static"
TICKER = (STATIC / "js" / "ticker.js").read_text(encoding="utf-8")
CSS = (STATIC / "css" / "components.css").read_text(encoding="utf-8")


def _rule(selector: str) -> str:
    found = re.search(re.escape(selector) + r"\{([^}]*)\}", CSS)
    assert found, selector
    return found.group(1)


def test_reduced_motion_shows_the_wins_one_by_one() -> None:
    assert "if (RM) { oneByOne(" in TICKER and "classList.add('one')" in TICKER
    assert "setInterval(" in TICKER and "document.hidden" in TICKER and "isCovered()" in TICKER
    assert "clearInterval(timer)" in TICKER  # a new state does not leave an old timer


def test_one_by_one_fades_without_moving() -> None:
    one = _rule(".tk.one")
    assert "animation:none" in one and "transition:opacity" in one
    assert "transform" not in one
    assert "opacity:1" in _rule(".tk.one.in")

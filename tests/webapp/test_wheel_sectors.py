"""The wheel never lands on a sector that shows something else than the prize actually won: when
the owner edited the wheel while it was open, the wheel redraws it, judged by what it has drawn,
not by the page's state (a refresh of the state does not repaint a wheel by itself)."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

SECTORS = Path(__file__).resolve().parents[2] / "src/shop_bot/webapp/static/js/games/sectors.js"
NODE = shutil.which("node")
HELD = [{"id": 1, "name": "1 видео", "rarity": 1}, {"id": 2, "name": "Пусто", "rarity": 0}]
EDITED = [{"id": 1, "name": "🎟 Попытки ×3", "rarity": 1}, HELD[1]]
needs_node = pytest.mark.skipif(NODE is None, reason="node is not installed")


def _won(prize_id: int | None, name: str) -> dict:
    return {"prize_id": prize_id, "product_name": name, "price_cents": 0, "rarity": 2}


def _run(steps: str) -> list:
    """Runs `steps` (JS, `out(x)` collects x) after sectors.js in node: the list of outs."""
    assert NODE is not None
    code = SECTORS.read_text(encoding="utf-8").replace("export function", "function")
    code += f"\nconst HELD = {json.dumps(HELD)}, EDITED = {json.dumps(EDITED)}, outs = [];"
    code += f"\nconst out = x => outs.push(x === undefined ? null : x);\n{steps}"
    code += "\nconsole.log(JSON.stringify(outs));"
    # S603: a fixed command (node from PATH) whose input is this repository's own module.
    done = subprocess.run(  # noqa: S603
        [NODE, "--input-type=module"], input=code, capture_output=True, encoding="utf-8", check=True
    )
    return json.loads(done.stdout)


def _names(prizes: list | None) -> list | None:
    return None if prizes is None else [(p["id"], p["name"]) for p in prizes]


@needs_node
def test_the_wheel_redraws_the_sector_the_owner_changed() -> None:
    same, unknown, edited, added = _run(
        f"""
        out(wonSectors(HELD, {json.dumps(_won(1, "1 видео"))}));
        out(wonSectors(HELD, {json.dumps(_won(None, "1 видео"))}));
        out(wonSectors(HELD, {json.dumps(_won(1, "🎟 Попытки ×3"))}));
        out(wonSectors(HELD, {json.dumps(_won(7, "Сюрприз"))}));
        """
    )
    assert same is None and unknown is None  # on screen already / the segment index decides
    assert _names(edited) == [(1, "🎟 Попытки ×3"), (2, "Пусто")]
    assert [p["id"] for p in added] == [1, 2, 7]


@needs_node
def test_a_refreshed_state_does_not_hide_a_stale_wheel() -> None:
    """The tab comes back: the state now has the edited sector, the wheel still shows the old one.
    The play is judged by what the wheel has drawn, so the sector is redrawn before the spin."""
    won = json.dumps(_won(1, "🎟 Попытки ×3"))
    (by_state, by_wheel, again) = _run(
        f"""
        const wheel = drawnSectors(HELD);
        out(wonSectors(EDITED, {won}));  // what the old check compared with: no redraw
        out(wheel.play({won}));
        out(wheel.play({won}));
        """
    )
    assert by_state is None
    assert _names(by_wheel) == [(1, "🎟 Попытки ×3"), (2, "Пусто")]
    assert again is None  # drawn now: nothing to repaint


@needs_node
def test_the_wheel_repaints_when_the_state_changes_its_sectors() -> None:
    won = json.dumps(_won(1, "🎟 Попытки ×3"))
    (unchanged, refreshed, play, tier) = _run(
        f"""
        const wheel = drawnSectors(HELD);
        out(wheel.state(HELD.map(p => ({{ ...p }}))));
        out(wheel.state(EDITED));
        out(wheel.play({won}));
        out(wheel.tier(HELD));
        """
    )
    assert unchanged is None  # the same sectors: nothing to repaint
    assert _names(refreshed) == _names(EDITED)
    assert play is None  # the refresh already painted the won prize
    assert _names(tier) == _names(HELD)


def test_the_wheel_keeps_what_it_has_drawn() -> None:
    wheel = (SECTORS.parent / "wheel.js").read_text(encoding="utf-8")
    app = (SECTORS.parents[1] / "app.js").read_text(encoding="utf-8")
    assert "import { drawnSectors } from './sectors.js';" in wheel
    assert "paint(drawn.play(res));" in wheel and "drawn.state(ctx.tier().prizes)" in wheel
    assert "wonSectors(ctx.tier()" not in wheel  # never judged by the page's state
    assert "mod.onState()" in app

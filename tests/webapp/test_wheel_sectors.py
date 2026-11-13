"""The wheel never lands on a sector that shows something else than the prize actually won: when
the owner edited the wheel while it was open, the play's answer redraws the won sector."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

SECTORS = Path(__file__).resolve().parents[2] / "src/shop_bot/webapp/static/js/games/sectors.js"
NODE = shutil.which("node")
HELD = [{"id": 1, "name": "1 видео", "rarity": 1}, {"id": 2, "name": "Пусто", "rarity": 0}]


def _won(prize_id: int | None, name: str) -> dict:
    return {"prize_id": prize_id, "product_name": name, "price_cents": 0, "rarity": 2}


def _sectors(res: dict) -> list | None:
    """wonSectors(HELD, res), run by node."""
    assert NODE is not None
    code = SECTORS.read_text(encoding="utf-8").replace("export function", "function")
    code += f"\nconsole.log(JSON.stringify(wonSectors({json.dumps(HELD)}, {json.dumps(res)})));"
    # S603: a fixed command (node from PATH) whose input is this repository's own module.
    out = subprocess.run(  # noqa: S603
        [NODE, "--input-type=module"], input=code, capture_output=True, encoding="utf-8", check=True
    )
    return json.loads(out.stdout)


@pytest.mark.skipif(NODE is None, reason="node is not installed")
def test_the_wheel_redraws_the_sector_the_owner_changed() -> None:
    assert _sectors(_won(1, "1 видео")) is None  # the sector already shows it
    assert _sectors(_won(None, "1 видео")) is None  # no prize id: the segment index decides
    edited = _sectors(_won(1, "🎟 Попытки ×3"))
    assert edited is not None
    assert [(p["id"], p["name"]) for p in edited] == [(1, "🎟 Попытки ×3"), (2, "Пусто")]
    added = _sectors(_won(7, "Сюрприз"))
    assert added is not None and [p["id"] for p in added] == [1, 2, 7]


def test_the_wheel_uses_the_won_sectors() -> None:
    wheel = (SECTORS.parent / "wheel.js").read_text(encoding="utf-8")
    assert "import { wonSectors } from './sectors.js';" in wheel
    assert "wonSectors(ctx.tier().prizes, res)" in wheel

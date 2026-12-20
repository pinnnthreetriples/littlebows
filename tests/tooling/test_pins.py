"""The versions pinned outside the manifests (scripts/pins.py): read from our files, compared with the newest."""

import importlib.util
import json
import sys
from pathlib import Path

import httpx

_SPEC = importlib.util.spec_from_file_location(
    "pins", Path(__file__).parents[2] / "scripts" / "pins.py"
)
assert _SPEC and _SPEC.loader
pins = importlib.util.module_from_spec(_SPEC)
sys.modules["pins"] = pins  # its dataclass looks its module up there
_SPEC.loader.exec_module(pins)

ANSWERS = {
    "https://registry.npmjs.org/aislop/latest": json.dumps({"version": "9.9.9"}),
    "https://pypi.org/pypi/pip-audit/json": json.dumps({"info": {"version": "2.10.1"}}),
    "https://nodejs.org/dist/index.json": json.dumps(
        [
            {"version": "v27.1.0", "lts": False},
            # an older line's security release, newer by date than the newest line's last one
            {"version": "v24.99.0", "lts": "Krypton"},
            {"version": "v26.3.0", "lts": "Jod"},
        ]
    ),
    pins.PYTHON_VERSIONS: json.dumps(
        [
            {"version": "3.100.0a1", "stable": False},
            {"version": "3.99.2", "stable": True},
            {"version": "3.13.9", "stable": True},
        ]
    ),
    "https://raw.githubusercontent.com/tdlib/telegram-bot-api/master/CMakeLists.txt": (
        "cmake_minimum_required(VERSION 3.10)\nproject(TelegramBotApi VERSION 99.1 LANGUAGES CXX C)\n"
    ),
}


def fake(url: str) -> str:
    return ANSWERS[url]


def test_every_pin_is_read_from_our_files() -> None:
    found = {p.name: p for p in pins.pins(fake)}
    assert set(found) == {
        "aislop",
        "pip-audit",
        "Node (game)",
        "Node (aislop job)",
        "Python (CI)",
        "telegram-bot-api (version only)",
    }
    assert all(p.ours != "?" for p in found.values()), found


def test_newest_versions_are_compared() -> None:
    found = {p.name: p for p in pins.pins(fake)}
    assert found["aislop"].newest == "9.9.9" and found["aislop"].behind
    assert found["pip-audit"].behind is False
    # our major line, not the newest major: 24.x stays 24.x
    assert found["Node (game)"].newest == "24.99.0"
    # the plain `node-version` of CI follows the newest long-term-support major, not the latest by date
    assert found["Node (aislop job)"].newest == "26"
    assert found["Python (CI)"].newest == "3.99"
    assert found["telegram-bot-api (version only)"].newest == "99.1"


def test_a_source_that_fails_is_unknown_not_an_error() -> None:
    def down(url: str) -> str:
        raise httpx.ConnectError("offline")

    found = pins.pins(down)
    assert {p.newest for p in found} == {"?"}
    assert {p.behind for p in found} == {None}


def test_report_lists_every_pin() -> None:
    text = pins.report(pins.pins(fake), markdown=True)
    assert text.count("\n| ") == 7  # the header and six pins
    assert "| aislop |" in text and "behind" in text


def test_files_that_disagree_count_as_behind(tmp_path, monkeypatch) -> None:
    (tmp_path / "ci.yml").write_text("run: npx --yes aislop@0.13.1 ci\n", encoding="utf-8")
    (tmp_path / "AGENTS.md").write_text("npx --yes aislop@0.14.0 ci\n", encoding="utf-8")
    monkeypatch.setattr(pins, "ROOT", tmp_path)
    ours = pins.found(r"aislop@([\d.]+)", "ci.yml", "AGENTS.md")
    assert ours == "0.13.1|0.14.0"
    assert pins.Pin("aislop", "", ours, "0.14.0").behind is True
    assert pins.found(r"aislop@([\d.]+)", "missing.yml") == "?"

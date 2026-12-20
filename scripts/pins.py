"""Versions pinned outside the package manifests: Dependabot never sees them, this script does.

Usage: python scripts/pins.py [--markdown]
Prints one line per pin: what, where, ours, the newest, and whether we are behind. Never fails on a stale pin
(a newer tool is news, not a broken build); a pin it cannot read or a source it cannot reach is shown as «?».
Run weekly by .github/workflows/audit.yml (the job `pins`) and by the weekly update routine (docs/UPDATES.md).
"""

from __future__ import annotations

import json
import re
import sys
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
TIMEOUT_S = 15

Fetch = Callable[[str], str]


@dataclass(frozen=True)
class Pin:
    name: str
    where: str
    ours: str
    newest: str

    @property
    def behind(self) -> bool | None:
        """True when the newest differs from ours; None when either side is unknown."""
        if "?" in (self.ours, self.newest):
            return None
        return self.ours != self.newest  # «a|b» (the files disagree) never equals a version


def fetch(url: str) -> str:
    answer = httpx.get(
        url, timeout=TIMEOUT_S, headers={"User-Agent": "littlebows-pins"}, follow_redirects=True
    )
    answer.raise_for_status()
    return answer.text


def found(pattern: str, *paths: str) -> str:
    """Every value of `pattern`'s first group in the files (globs allowed): the one value, «?» when there is
    none, and «a|b» when the files disagree (a half-done bump), which always counts as behind."""
    values: set[str] = set()
    for path in paths:
        for file in sorted(ROOT.glob(path)):
            values.update(re.findall(pattern, file.read_text(encoding="utf-8"), re.MULTILINE))
    if not values:
        return "?"
    return "|".join(sorted(values))


def safely(source: Callable[[], str]) -> str:
    try:
        return source()
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError, StopIteration):
        return "?"


def npm_latest(get: Fetch, package: str) -> str:
    return json.loads(get(f"https://registry.npmjs.org/{package}/latest"))["version"]


def pypi_latest(get: Fetch, package: str) -> str:
    return json.loads(get(f"https://pypi.org/pypi/{package}/json"))["info"]["version"]


def node_releases(get: Fetch) -> list[dict]:
    return json.loads(get("https://nodejs.org/dist/index.json"))


def node_same_line(releases: list[dict], ours: str) -> str:
    """The newest release of our major line (24.11.0 -> the newest 24.x)."""
    major = ours.split(".")[0]
    for r in releases:  # newest first
        if r["version"].lstrip("v").split(".")[0] == major:
            return r["version"].lstrip("v")
    return "?"


def node_lts_major(releases: list[dict]) -> str:
    """The newest long-term-support major (what CI's plain `node-version: 22` should follow). The list is sorted
    by date, and an older line's security release can be newer than the newest line's last one: take the max."""
    return str(max(int(r["version"].lstrip("v").split(".")[0]) for r in releases if r.get("lts")))


PYTHON_VERSIONS = (
    "https://raw.githubusercontent.com/actions/python-versions/main/versions-manifest.json"
)


def python_latest_minor(get: Fetch) -> str:
    """The newest stable Python line CI can install, e.g. 3.14 (setup-python's own list, newest first)."""
    newest = next(v["version"] for v in json.loads(get(PYTHON_VERSIONS)) if v.get("stable"))
    return ".".join(newest.split(".")[:2])


def bot_api_version(get: Fetch) -> str:
    """The version the official Telegram Bot API server's master branch declares."""
    text = get("https://raw.githubusercontent.com/tdlib/telegram-bot-api/master/CMakeLists.txt")
    m = re.search(r"project\(TelegramBotApi\s+VERSION\s+([\d.]+)", text)
    if not m:
        raise ValueError("no version in CMakeLists.txt")
    return m.group(1)


def pins(get: Fetch = fetch) -> list[Pin]:
    releases: list[dict] = []
    try:
        releases = node_releases(get)
    except (httpx.HTTPError, ValueError):
        pass
    nvmrc = found(r"^\s*([\d.]+)", "prototypes/minigames-next/.nvmrc")
    return [
        Pin(
            "aislop",
            ".github/workflows/ci.yml, AGENTS.md",
            found(r"aislop@([\d.]+)", ".github/workflows/ci.yml", "AGENTS.md"),
            safely(lambda: npm_latest(get, "aislop")),
        ),
        Pin(
            "pip-audit",
            ".github/workflows/audit.yml",
            found(r"pip-audit==([\d.]+)", ".github/workflows/audit.yml"),
            safely(lambda: pypi_latest(get, "pip-audit")),
        ),
        Pin(
            "Node (game)",
            "prototypes/minigames-next/.nvmrc",
            nvmrc,
            safely(lambda: node_same_line(releases, nvmrc)),
        ),
        Pin(
            "Node (aislop job)",
            ".github/workflows/ci.yml",
            found(r"node-version:\s*(\d+)\s*$", ".github/workflows/ci.yml"),
            safely(lambda: node_lts_major(releases)),
        ),
        Pin(
            "Python (CI)",
            ".github/workflows/*.yml",
            found(r'python-version:\s*"([\d.]+)"', ".github/workflows/*.yml"),
            safely(lambda: python_latest_minor(get)),
        ),
        Pin(
            "telegram-bot-api (version only)",
            "deploy/bot-api/PIN",
            found(r"^VERSION=([\d.]+)", "deploy/bot-api/PIN"),
            safely(lambda: bot_api_version(get)),
        ),
    ]


def report(found_pins: list[Pin], markdown: bool) -> str:
    def mark(p: Pin) -> str:
        return {True: "behind", False: "ok", None: "?"}[p.behind]

    if markdown:
        rows = [
            f"| {p.name} | `{p.where}` | {p.ours} | {p.newest} | {mark(p)} |" for p in found_pins
        ]
        return "\n".join(
            [
                "### Pins outside the manifests",
                "",
                "| What | Where | Ours | Newest | |",
                "|---|---|---|---|---|",
                *rows,
            ]
        )
    return "\n".join(
        f"{mark(p):6}  {p.name}: {p.ours} -> {p.newest}  ({p.where})" for p in found_pins
    )


if __name__ == "__main__":
    print(report(pins(), "--markdown" in sys.argv))

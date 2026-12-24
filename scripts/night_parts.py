"""Which of the game's page tests a run takes and on how many machines (.github/workflows/game-nightly.yml, the job `plan`).

Usage: git diff --name-only --no-renames -z <base> HEAD | python scripts/night_parts.py only <base>
       npm run --silent e2e:night -- <only> --list | python scripts/night_parts.py deal [--may-be-empty]

`only` prints `only=--only-changed=<base>`: Playwright then takes the changed specs and those that import a changed file.
It prints `only=` (every test) when the change touches what the whole run stands on. `deal` prints `parts=[1, 2, …]`,
the numbers of the machines.
"""

from __future__ import annotations

import json
import math
import re
import sys
from collections.abc import Iterable

GAME = "prototypes/minigames-next/"
# A change here is a change of every test. Most of it is not imported by the specs, so Playwright would not see it.
WHOLE = frozenset(
    {
        ".github/workflows/game-nightly.yml",
        "scripts/night_parts.py",
        *(
            GAME + name
            for name in (
                ".nvmrc",
                "package.json",
                "package-lock.json",
                "playwright.config.ts",
                "playwright.night.config.ts",
                "tests/e2e/fast.ts",
                "tests/e2e/gpu-setup.ts",
                "tests/e2e/helpers.ts",
                "tools/gl.mjs",
            )
        ),
    }
)

# Seconds one test takes on GitHub's machine (two runs of 2026-12-24), for the specs that are far from USUAL. A wrong number
# only makes the machines work longer or shorter: every listed test runs whatever is written here.
SECONDS = {
    "long": 234,
    "withdraw": 97,
    "memory": 84,
    "intro": 42,
    "chest-memory": 38,
    "dims": 34,
    "sapper": 26,
}
USUAL = 14
# the tests' time on one machine; the job's own limit is 40 minutes
TARGET = 13.5 * 60

_TEST = re.compile(r"^\s*(?:\S*/)?([\w-]+)\.spec\.ts:\d+:\d+ › ")


def only(paths: Iterable[str], base: str) -> str:
    """Playwright's argument that leaves only the changed tests, or nothing: all of them."""
    return "" if WHOLE.intersection(paths) else f"--only-changed={base}"


def machines(listed: str) -> int:
    """How many machines the tests of `playwright test --list` need; 0 when it lists none."""
    specs = [m[1] for m in map(_TEST.match, listed.splitlines()) if m]
    return math.ceil(sum(SECONDS.get(spec, USUAL) for spec in specs) / TARGET)


def main(argv: list[str], given: str) -> None:
    match argv[1:]:
        case ["only", base]:
            print(f"only={only((p for p in given.split('\0') if p), base)}")
        case ["deal", *rest]:
            count = machines(given)
            if not count and "--may-be-empty" not in rest:
                sys.exit("no tests in the list: a full run cannot be empty")
            print(f"parts={json.dumps(list(range(1, count + 1)))}")
        case _:
            sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv, sys.stdin.read())

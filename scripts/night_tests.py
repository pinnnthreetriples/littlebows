"""Which of the game's night tests run, and on how many machines (.github/workflows/game-nightly.yml, the job `plan`).

Usage: python3 scripts/night_tests.py <listed> <chosen>
       git diff --name-only --no-renames -z <base> HEAD | python3 scripts/night_tests.py <listed> <chosen> --changed
<listed> is what `playwright test --list` printed; the chosen lines go to <chosen> (for `--test-list`), the machines'
numbers to stdout: `machines=[1, 2]`. A night runs every test. With --changed, a pull request, only the tests of the spec
files it edits run, and a few of all the others when it changes what they share: the rest waits for the night.
"""

from __future__ import annotations

import sys
from collections import defaultdict
from collections.abc import Iterable
from pathlib import Path
from zlib import crc32

E2E = "prototypes/minigames-next/tests/e2e/"
# what every test stands on: the helpers beside the specs, and this run itself
SHARED = (
    E2E,
    "prototypes/minigames-next/playwright.night.config.ts",
    ".github/workflows/game-nightly.yml",
    "scripts/night_tests.py",
)
# With three browsers on a machine, 2.5 times faster than one (measured 2026-12-24, 696 tests in 230 minutes with one):
NIGHT = 80  # tests on one machine at night: about 11 minutes
DAY = 24  # and on a pull request, whose author waits: the slowest file, the withdrawal (40 tests of 96 s), takes 15 minutes
MOST = 2 * DAY  # of the edited files: two machines of the twenty all the pull requests share
FEW = 12  # of all the files, when what they share changes


def listed(printed: str) -> list[str]:
    return [line.strip() for line in printed.splitlines() if " › " in line]


def share(tests: list[str], most: int) -> list[str]:
    """At most `most` of the tests, the same ones each time, picked by their names' checksums: every n-th of a list made by
    loops is always the same screen or window size (every third of `lengths` was two screens of its six)."""
    picked = set(sorted(tests, key=lambda test: crc32(test.split(" › ", 1)[1].encode()))[:most])
    return [test for test in tests if test in picked]


def for_change(tests: list[str], paths: Iterable[str]) -> list[str]:
    """The tests a pull request runs: of the files it edits, the shortest first, each its equal part of what is left of MOST."""
    touched = [path for path in paths if path.startswith(SHARED)]
    files: dict[str, list[str]] = defaultdict(list)
    for test in tests:
        if E2E + test.split(":")[0] in touched:
            files[test.split(":")[0]].append(test)
    chosen: list[str] = []
    for done, file in enumerate(sorted(files.values(), key=len)):
        chosen += share(file, (MOST - len(chosen)) // (len(files) - done))
    if any(not path.endswith(".spec.ts") for path in touched):
        chosen += share(tests, FEW)
    return list(dict.fromkeys(chosen))


def main(argv: list[str], changed: str) -> None:
    source, target = argv[1:3]
    tests = listed(Path(source).read_text(encoding="utf-8"))
    if not tests:
        sys.exit("no tests in the list: Playwright found none")
    day = "--changed" in argv
    chosen = for_change(tests, changed.split("\0")) if day else tests
    Path(target).write_text("".join(f"{test}\n" for test in chosen), encoding="utf-8")
    print(f"{len(chosen)} of {len(tests)} tests", file=sys.stderr)
    print(f"machines={list(range(1, -(-len(chosen) // (DAY if day else NIGHT)) + 1))}")


if __name__ == "__main__":
    main(sys.argv, sys.stdin.read() if "--changed" in sys.argv else "")

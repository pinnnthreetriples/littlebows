"""Which parts of the project a change touches, for CI (.github/workflows/ci.yml, the job `changes`).

Usage: git diff --name-only --no-renames -z <base> HEAD | python scripts/ci_parts.py
Prints `bot`, `game` and `build` as `=true|false`; with --all (nothing to compare with) all are true.
"""

from __future__ import annotations

import sys
from collections.abc import Iterable

# the game's source: the bot's own code is not touched
GAME = ("prototypes/minigames-next/",)
# the build the bot serves and the hash of its sources (scripts/build_game.sh): CI compares it with its own, whose tests the
# sources have passed
BUILD = ("src/shop_bot/webapp/next/", "src/shop_bot/webapp/next.source")
# what both stand on: the API between the bot and the game, and CI itself
SHARED = ("src/shop_bot/webapp/", ".github/", "scripts/ci_parts.py", "scripts/ci_proven.py")


def parts(paths: Iterable[str]) -> tuple[bool, bool, bool]:
    """(bot, game, build) for the changed paths. A path not known here belongs to the bot."""
    bot = game = build = False
    for path in paths:
        if path.startswith(GAME):
            game = True
        elif path.startswith(BUILD):
            build = True
        elif path.startswith(SHARED):
            bot = game = True
        else:
            bot = True
    return bot, game, build


def main(argv: list[str], listed: str) -> None:
    found = (True, True, True) if "--all" in argv else parts(p for p in listed.split("\0") if p)
    for name, touched in zip(("bot", "game", "build"), found, strict=True):
        print(f"{name}={str(touched).lower()}")


if __name__ == "__main__":
    main(sys.argv, "" if sys.stdin.isatty() else sys.stdin.read())

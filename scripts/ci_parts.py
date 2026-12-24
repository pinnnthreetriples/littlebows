"""Which parts of the project a change touches, for CI (.github/workflows/ci.yml, the job `changes`).

Usage: git diff --name-only --no-renames -z <base> HEAD | python scripts/ci_parts.py
Prints `bot=true|false` and `game=true|false`; with --all (nothing to compare with) both are true.
"""

from __future__ import annotations

import sys
from collections.abc import Iterable

# the game's source and its committed build: the bot's own code is not touched
GAME = ("prototypes/minigames-next/", "src/shop_bot/webapp/next/")
# what both stand on: the API between the bot and the game, and CI itself
SHARED = ("src/shop_bot/webapp/", ".github/", "scripts/ci_parts.py", "scripts/ci_proven.py")


def parts(paths: Iterable[str]) -> tuple[bool, bool]:
    """(bot, game) for the changed paths. A path not known here belongs to the bot."""
    bot = game = False
    for path in paths:
        if path.startswith(GAME):
            game = True
        elif path.startswith(SHARED):
            bot = game = True
        else:
            bot = True
    return bot, game


def main(argv: list[str], listed: str) -> None:
    bot, game = (True, True) if "--all" in argv else parts(p for p in listed.split("\0") if p)
    print(f"bot={str(bot).lower()}")
    print(f"game={str(game).lower()}")


if __name__ == "__main__":
    main(sys.argv, "" if sys.stdin.isatty() else sys.stdin.read())

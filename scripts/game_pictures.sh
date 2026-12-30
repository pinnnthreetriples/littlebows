#!/usr/bin/env bash
# The hash of everything the game's pictures are made of, in the given commit, and of the workflow that makes them: CI takes the
# pictures an earlier run has made of the same things (.github/workflows/ci.yml, the job `game`).
# tests/tooling/test_game_source.py: nothing is missing here.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)/prototypes/minigames-next"
{
  git rev-parse "${1:?a commit}:.github/workflows/ci.yml"
  git ls-tree -r "$1" -- art tools/build-assets.mjs tools/pack-tight.mjs tools/glob-hook.mjs tools/glob-sorted.mjs \
    src/design/art.ts src/design/brand.ts src/design/reelsSkin.ts src/design/demoSilver.ts package.json package-lock.json .nvmrc
} | git hash-object --stdin

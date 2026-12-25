#!/usr/bin/env bash
# The hash of everything the game is built from, in the given commit. `scripts/build_game.sh` writes it beside the build
# (src/shop_bot/webapp/next.source), CI and scripts/deploy.sh compare: is this build of these sources?
set -euo pipefail
cd "$(git rev-parse --show-toplevel)/prototypes/minigames-next"
git ls-tree -r "${1:?a commit}" -- src art tools index.html vite.config.ts tsconfig.json package.json package-lock.json .nvmrc \
  | git hash-object --stdin

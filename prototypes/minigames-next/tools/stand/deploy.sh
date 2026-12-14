#!/usr/bin/env bash
# Puts this branch's PixiJS game on the TEST stand (https://games-test.noxxshop.com, the test bot's button).
# Never production. Works from any clone of the repository, in Git Bash on Windows too:
#
#   bash prototypes/minigames-next/tools/stand/deploy.sh [app-ref]
#
#   app-ref  the bot code the stand runs; default origin/feature/stand-build-flex
#
# Steps: npm ci (once) → pictures (tools/build-assets.mjs) → npm run build (design guard + types + vite) →
# a commit whose tree is ONLY dist/ under prototypes/minigames/next/ (refs/stand/next; your branch and working
# tree are not touched) → scripts/deploy_test.sh from origin/feature/test-stand with LB_TEST_PROTO=that commit.
#
# Needs on the machine (never in git):
#   - SSH key access to root@144.31.102.56 (SHOPBOT_KEY=/path/to/key if it is not your default key);
#   - ~/.littlebows-test-token: the test bot's token, read only when the stand is created for the first time.
# Temporary files go to prototypes/minigames-next/trash/ (ignored by git; nothing is deleted).
set -euo pipefail

game=$(cd "$(dirname "$0")/../.." && pwd)
cd "$game"
repo=$(git rev-parse --show-toplevel)
APP="${1:-origin/feature/stand-build-flex}"

git fetch -q origin feature/test-stand feature/stand-build-flex
[ -d node_modules ] || npm ci
node tools/build-assets.mjs
npm run build

work="$game/trash/stand-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$work/tree/prototypes/minigames/next"
cp -r dist/. "$work/tree/prototypes/minigames/next/"
gitdir=$(git rev-parse --absolute-git-dir)
tree=$(cd "$work/tree" && GIT_DIR="$gitdir" GIT_WORK_TREE="$work/tree" GIT_INDEX_FILE="$work/index" \
  sh -c 'git -c core.autocrlf=false add -A -f prototypes/minigames/next && git write-tree')
commit=$(git commit-tree -m "stand: PixiJS game only ($(git rev-parse --short HEAD))" "$tree")
git update-ref refs/stand/next "$commit"

git show origin/feature/test-stand:scripts/deploy_test.sh > "$work/deploy_test.sh"
cd "$repo"
LB_TEST_PROTO=refs/stand/next bash "$work/deploy_test.sh" "$APP"

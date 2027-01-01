#!/usr/bin/env bash
# Builds the game of origin/main and opens the pull request that brings the build the bot serves (the server has no Node).
# Before a deploy, when main has a newer game than its build: scripts/deploy.sh says so. Needs the Node of .nvmrc and `gh`.
set -euo pipefail

REPO="pinnnthreetriples/littlebows"
GAME=prototypes/minigames-next
BUILD=src/shop_bot/webapp/next
here=$(cd "$(dirname "$0")" && pwd)

git fetch -q origin main
sha=$(git rev-parse origin/main)
source=$(bash "$here/game_source.sh" "$sha")
if [ "$(git show "$sha:$BUILD.source")" = "$source" ]; then
  echo "The build in main is of its own sources: nothing to do."
  exit 0
fi
# CI compares the build byte for byte
want="v$(git show "$sha:$GAME/.nvmrc" | tr -d 'v[:space:]')"
if [ "$(node --version)" != "$want" ]; then
  echo "Node $want is needed (.nvmrc), this is $(node --version)." >&2
  exit 1
fi

folder=$(mktemp -d)
trap 'git worktree remove --force "$folder/main" 2>/dev/null || true' EXIT
git worktree add -q --detach "$folder/main" "$sha"
cd "$folder/main/$GAME"
pnpm install --frozen-lockfile --prefer-offline
node tools/build-assets.mjs
pnpm run build:bot
cd "$folder/main"
git rm -rq "$BUILD"
mkdir -p "$BUILD"
cp -r "$GAME/dist-bot/." "$BUILD/"
echo "$source" > "$BUILD.source"
git add "$BUILD" "$BUILD.source"
branch="feature/game-build-${sha:0:9}"
git commit -qm "The game's build of ${sha:0:9}"
git push -q origin "HEAD:refs/heads/$branch"
gh api -X POST "repos/$REPO/pulls" -f title="Сборка игры для бота" -f head="$branch" -f base=main \
  -f body="Сборка игры из исходников main (${sha:0:9}), сделана \`scripts/build_game.sh\`. CI сравнивает её со своей побайтно." \
  --jq '.html_url'

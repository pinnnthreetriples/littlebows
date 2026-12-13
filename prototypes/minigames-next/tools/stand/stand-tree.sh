#!/usr/bin/env bash
# bash stand-tree.sh <game folder> : glues the game with esbuild into a fresh folder and records it in the stand checkout's git as the commit
# refs/stand/built (tree: prototypes/minigames/...). Nothing is pushed and no branch moves. Deploy it with
#   LB_TEST_PROTO=refs/stand/built bash scripts/deploy_test.sh feature/stand-build-flex
set -euo pipefail
W=/c/Users/pnj/AppData/Local/Temp/claude/s/955819072346/scratchpad
T=/c/Users/pnj/littlebows/.claude/worktrees/minigames-visuals-animations-49df6e
src=$1; out=$W/stand/$(date +%m%d-%H%M%S); mkdir -p $out/prototypes
(cd $W/tools && node build-esb.mjs "$src" $out/prototypes/minigames | head -2 && node chk-css.mjs $out/prototypes/minigames | tail -1 && node share-art.mjs $out/prototypes/minigames)
gd=$(git -C $T rev-parse --absolute-git-dir)
export GIT_DIR=$gd GIT_WORK_TREE=$out GIT_INDEX_FILE=$out.idx
(cd $out && git add -A -f . && tree=$(git write-tree) && c=$(git commit-tree -m "built from $(basename $src)" $tree) && git update-ref refs/stand/built $c && echo "built $c from $out")

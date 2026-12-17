#!/bin/sh
# copies the files this task changed over the HEAD snapshot in trash/jitter-after (other workers' unfinished edits stay out of the measurements)
cd "$(dirname "$0")/../.."
for f in src/ui/pixi/kit.ts src/ui/pixi/sticker.ts src/core/probe.ts src/design/parts/ui.ts; do cp "$f" "trash/jitter-after/$f"; done

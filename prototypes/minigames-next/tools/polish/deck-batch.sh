#!/bin/bash
# bash tools/polish/deck-batch.sh <prefix> : the summary shots of every outcome at the sizes (into docs/review/polish/06-deck-keys/)
P=${1:-after}
cd "$(dirname "$0")/../.."
for sz in 390x844 320x480; do
  node tools/polish/deck-shots.mjs $P-$sz-sold "secret&cards=3" $sz "s,w=600,s,w=600,s,w=4500,snap" > /dev/null
  node tools/polish/deck-shots.mjs $P-$sz-kept "secret&cards=3" $sz "g,w=900,g,w=900,g,w=4500,snap" > /dev/null
  node tools/polish/deck-shots.mjs $P-$sz-mixed "secret&cards=3" $sz "s,w=900,g,w=900,s,w=4500,snap" > /dev/null
  node tools/polish/deck-shots.mjs $P-$sz-surprise "cards=3" $sz "s,w=900,g,w=900,s,w=4500,snap" > /dev/null
done
echo batch-done

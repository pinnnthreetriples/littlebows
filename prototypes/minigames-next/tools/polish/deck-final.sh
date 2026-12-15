#!/bin/bash
# bash tools/polish/deck-final.sh : the "after" film of the nest (one sale, three quick sales) and the summaries
cd "$(dirname "$0")/../.."
S=docs/review/polish/06-deck-keys
START=1500 GAP=0 node tools/polish/deck-shots.mjs after-one-sale "secret&cards=5" 390x844 "slow=0.35,film=6,s,w=7000,slow=1" > /dev/null
node tools/polish/deck-sheet.mjs after-one-sale-sheet 6 280 after-one-sale-frame-1 after-one-sale-frame-2 after-one-sale-frame-3 after-one-sale-frame-4 after-one-sale-frame-5 after-one-sale-frame-6
for sz in 390x844 320x480; do
  node tools/polish/deck-shots.mjs after-$sz-sold "secret&cards=3" $sz "s,w=600,s,w=600,s,w=4500,snap" > /dev/null
  node tools/polish/deck-shots.mjs after-$sz-kept "secret&cards=3" $sz "g,w=900,g,w=900,g,w=4500,snap" > /dev/null
  node tools/polish/deck-shots.mjs after-$sz-mixed "secret&cards=3" $sz "s,w=900,g,w=900,s,w=4500,snap" > /dev/null
  node tools/polish/deck-shots.mjs after-$sz-surprise "cards=3" $sz "s,w=900,g,w=900,s,w=4500,snap" > /dev/null
done
echo final-done

#!/bin/bash
# bash tools/polish/deck-final.sh : the "after" shots (drafts into trash/polish-06-deck-keys/) and their JPG sheets in docs/review/polish/06-deck-keys/
cd "$(dirname "$0")/../.."
T=after
START=1400 GAP=0 node tools/polish/deck-shots.mjs $T-one "secret&cards=5" 390x844 "slow=0.35,film=12,s,w=4000,slow=1" > /dev/null
node tools/polish/deck-sheet.mjs after-1-one-sale 6 280 $T-one-frame-2 $T-one-frame-4 $T-one-frame-6 $T-one-frame-8 $T-one-frame-10 $T-one-frame-12
START=1200 GAP=0 node tools/polish/deck-shots.mjs $T-three "secret&cards=8" 390x844 "slow=0.4,s,w=1500,s,w=1500,film=6,s,w=5000,slow=1,snap" > /dev/null
node tools/polish/deck-sheet.mjs after-2-three-sales 7 250 $T-three-frame-1 $T-three-frame-2 $T-three-frame-3 $T-three-frame-4 $T-three-frame-5 $T-three-frame-6 $T-three-snap1
for sz in 390x844 320x480; do
  node tools/polish/deck-shots.mjs $T-$sz-sold "secret&cards=3" $sz "s,w=600,s,w=600,s,w=4500,snap" > /dev/null
  node tools/polish/deck-shots.mjs $T-$sz-kept "secret&cards=3" $sz "g,w=900,g,w=900,g,w=4500,snap" > /dev/null
  node tools/polish/deck-shots.mjs $T-$sz-mixed "secret&cards=3" $sz "s,w=900,g,w=900,s,w=4500,snap" > /dev/null
  node tools/polish/deck-shots.mjs $T-$sz-surprise "cards=3" $sz "s,w=900,g,w=900,s,w=4500,snap" > /dev/null
  node tools/polish/deck-sheet.mjs after-$([ $sz = 390x844 ] && echo 3-summaries-390 || echo 4-summaries-320) 4 300 $T-$sz-sold-snap1 $T-$sz-kept-snap1 $T-$sz-mixed-snap1 $T-$sz-surprise-snap1
done
node tools/polish/deck-shots.mjs $T-h320 "secret&cards=3" 320x480 "snap" > /dev/null
node tools/polish/deck-shots.mjs $T-h402 "secret&cards=3" 402x780 "snap" > /dev/null
OPEN=ÖFFNEN node tools/polish/deck-shots.mjs $T-hde "secret&cards=3&lang=de" 320x480 "snap" > /dev/null
node tools/polish/deck-shots.mjs $T-hc "secret&cards=5" 390x844 "s,w=4500,snap" > /dev/null
node tools/polish/deck-sheet.mjs after-5-hint-and-counter 4 300 $T-h320-snap1 $T-h402-snap1 $T-hde-snap1 $T-hc-snap1
echo final-done

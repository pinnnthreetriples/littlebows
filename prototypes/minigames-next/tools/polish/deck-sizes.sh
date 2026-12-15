#!/bin/bash
# bash tools/polish/deck-sizes.sh <prefix> : the deck (empty nest with its hint, after a key) and the summary at the other sizes
P=${1:-after}
cd "$(dirname "$0")/../.."
for sz in 402x874 402x780 844x390 320x480; do
  node tools/polish/deck-shots.mjs $P-$sz "secret&cards=3" $sz "snap,s,w=4200,snap,s,w=900,s,w=4500,snap" > /dev/null
done
echo sizes-done

#!/bin/bash
# Films every screen and prize path into <dir>, then builds a sheet: top row = reference (base/), bottom row = now.
# usage: bash dstool/regress.sh <dir>
set -u
O=$1; B=http://127.0.0.1:8745; mkdir -p "$O"
run() { node shot.mjs "$O/$1" "$B/$2" 390 780 1 "$3" 2>&1 | grep -v "^no errors$" | sed "s|^|[$1] |"; }
(run idle "index.html" steps_still.json & run home "funnel/home.html" steps_still.json & run almost "funnel/almost.html" steps_still.json; wait)
(run fwheel "funnel/wheel.html" steps_still.json & run findex "funnel/index.html" steps_still.json & run v1 "index.html?show=0" steps_rev3.json; wait)
(run d50 "index.html?show=6" steps_rev3.json & run em "index.html?show=3" steps_rev3.json & run t3 "index.html?show=1" steps_rev3.json; wait)
(run a "index.html?set=star&to=0" steps_rev3.json & run b "index.html?to=3" steps_turbo.json; wait)
run c "index.html?set=reg&show=6" steps_wheel.json
run d "funnel/chest.html?kind=normal&from=shop&bal=45&v=lll" steps_chain.json
python dstool/regress_sheet.py "$O"

# Compares two recordings of tests/e2e/same-look.spec.ts: animations one build makes and the other does not, and
# objects whose place, scale, rotation, alpha or text differ. A third file (a second run of the first build) marks
# timing noise: what already differs between two runs of the same build is not reported.
# Usage: python tools/same-look.py old.json new.json [old2.json]
import json, sys

old, new = (json.load(open(p, encoding="utf8")) for p in sys.argv[1:3])
noise = json.load(open(sys.argv[3], encoding="utf8")) if len(sys.argv) > 3 else None
bad = 0
for scene in old:
    o, n = set(old[scene]["tweens"]), set(new.get(scene, {}).get("tweens", []))
    z = set(noise[scene]["tweens"]) if noise else o
    only_old = sorted(x for x in o - n if x in z)
    only_new = sorted(x for x in n - o if not noise or x not in (z ^ o))
    print(f"== {scene}: animations old {len(o)}, new {len(n)}; only old {len(only_old)}, only new {len(only_new)}")
    for x in only_old[:40]:
        print("  - ", x[:220])
    for x in only_new[:40]:
        print("  + ", x[:220])
    bad += len(only_old) + len(only_new)
    for frame, rows in old[scene]["frames"].items():
        nr = new.get(scene, {}).get("frames", {}).get(frame, [])
        zr = noise[scene]["frames"].get(frame, []) if noise else rows
        stable = set(rows) & set(zr)
        miss = [r for r in rows if r in stable and r not in set(nr)]
        print(f"   frame {frame}: objects old {len(rows)}, new {len(nr)}, stable {len(stable)}, changed {len(miss)}")
        for r in miss[:15]:
            print("     ~ ", r[:200])
        bad += len(miss)
print("DIFFERENCES", bad)

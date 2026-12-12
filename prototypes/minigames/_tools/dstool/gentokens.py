# One-off: writes ds/tokens.css from the palette and the scales in lib.py. After this the CSS file is the source and is edited by hand.
import sys, os
sys.path.insert(0, "dstool")
from lib import *
pal, mp = palette()
order = ["white", "black", "gold", "yellow", "orange", "red", "pink", "violet", "ink", "blue", "green"]
NOTE = {"gold": "gold: rewards, frames, lamps", "yellow": "pale highlights", "orange": "hot glow, fire, turbo", "red": "ribbons, rubies, danger", "pink": "magenta sectors and sparks",
        "violet": "the night-carnival base: panels, buttons, text shadows", "ink": "the darkest tones: outlines and drop shadows", "blue": "blue sectors and video cards", "green": "go, success, the main button"}
key = lambda n: int(n.split("-")[1]) if "-" in n else 0
L = ["/* Design tokens — the single source of every colour, time, curve and layer in the games.",
     "   Nothing else in the project may hold a raw colour, a raw duration or a raw curve: `python ds/check.py` enforces it.",
     "   Colours are stored as channels so any of them takes an alpha: rgb(var(--gold-5)) or rgb(var(--gold-5) / .5).",
     "   Scripts read this file through ds/tokens.js: color(\"gold-5\", .5), D.medium2, E.pop. */", ":root {", "  --ds: 1;", "",
     "  /* ---- palette: 1 is the lightest step of a family ---- */", "  --white: 255 255 255;", "  --black: 0 0 0;"]
for fam in order[2:]:
    names = sorted([n for n in pal if n.split("-")[0] == fam], key=key)
    if not names: continue
    L.append(f"  /* {NOTE[fam]} */")
    row = []
    for n in names: row.append(f"--{n}: {pal[n][0]} {pal[n][1]} {pal[n][2]};")
    for i in range(0, len(row), 4): L.append("  " + " ".join(row[i:i + 4]))
find = lambda c: mp[c]
L += ["", "  /* ---- roles: what a colour is for. New code uses a role when one fits ---- */",
      "  --text: var(--white);", f"  --reward: var(--{find((255, 214, 107))});      /* the gold of every prize number and coin glow */",
      f"  --shade: var(--{find((40, 0, 70))});       /* drop shadows and outlines on the violet base */", f"  --shade-deep: var(--{find((30, 0, 50))});  /* pressed and inset shadows */",
      "", "  /* ---- time: an action takes one of sixteen steps ----", "     short: answers to a finger · medium: buttons, rows, small moves · long: cards, windows, flights · xlong: landings and shows */"]
for g in ("short", "medium", "long", "xlong"):
    L.append("  " + " ".join(f"--t-{k}: {v}ms;" for k, v in ACT.items() if k.startswith(g)))
L += ["  /* ambient loops (breathing, swaying, lamps): neighbouring steps are deliberately out of step with each other */"]
lp = [f"--t-{k}: {v / 1000:g}s;" for k, v in LOOP.items()]
for i in range(0, len(lp), 6): L.append("  " + " ".join(lp[i:i + 6]))
L += ["", "  /* ---- curves. Enter with `out`, leave with `in`, loop with `inout`; `pop` overshoots, `windup` pulls back first.",
      "     The same names exist for GSAP in ds/tokens.js (E.out, E.pop …) ---- */"]
for k, v in CSS_E.items(): L.append(f"  --e-{k}: {v};")
L += ["}", ""]
os.makedirs(f"{R}/ds", exist_ok=True); wr(f"{R}/ds/tokens.css", "\n".join(L)); print(len(pal), "colours written")

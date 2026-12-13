# Quality tools of the prototype

Four checks, each one command. They only read the game folder; everything they write goes to the folder you name (or next to this file).

## Install (once)

Node packages live outside the game, in the scratchpad folder `devtools/` (stylelint, pixelmatch, pngjs, playwright-core):

```
cd <scratchpad>/devtools
npm install
```

The browser is the installed Google Chrome (`channel: "chrome"`, nothing is downloaded). The stand-in API server is `mock_pay.py` (python 3).
Paths to both are read from `LB_DEVTOOLS` (default: the scratchpad `devtools/`) and `LB_MOCK` (default: the scratchpad `mock_pay.py`), see `visual/lib.mjs`.
Everything uses ports 8780-8789, one Chrome and one server at a time, and closes them by PID at the end.

Below `G` is the game folder (`proto-arc`, `proto-base`, ...), run from anywhere.

## 1. Visual regression (`visual/`)

```
node _tools/visual/capture.mjs G OUT             # 41 frames: 38 at 390x844 + 3 main ones also at 430x560 and 360x640 (about 7 min)
node _tools/visual/capture.mjs G OUT --only home,profile      # some scenarios (ids in visual/screens.mjs)
node _tools/visual/compare.mjs A_DIR B_DIR [--out DIR]        # pixelmatch of every frame, report.html (A | B | diff, worst first)
```

`compare` exits 1 when a frame differs by more than 120 pixels (`--max-pixels`, colour distance `--threshold 0.12`), changed size or is on one side only.
The baseline (frames of `proto-base`) is kept in `<scratchpad>/vr/base`. Typical use:

```
node _tools/visual/capture.mjs G vr/now && node _tools/visual/compare.mjs vr/base vr/now
```

How a frame is made steady: Chrome emulates reduced motion, `Math.random` is seeded, one-second clocks are stopped, fonts and pictures are awaited
(a picture that came back broken is asked for again), every GSAP tween that is not a loop is waited out, then the global timeline, the ticker,
CSS/Web animations and media are paused and the wheel's own clock is pinned. The sparks canvases (`#fx`, `.win > canvas`) are hidden because their
particles come from a clock that differs per run (`--hide ""` shows them). The server is started with a long listen queue (`visual/mockrun.py`),
otherwise Windows drops connections and a frame lacks pictures.

## 2. Dead files (`dead/`)

```
node _tools/dead/dead.mjs G [--list] [--entries a.html,b.html] [--allow file]
```

Walks from the pages a player reaches (index.html, shell/v3.html, shell/profile.html, funnel/chest.html, funnel/almost.html, funnel/nokeys.html) over
script/link/img/iframe, CSS url()/@import, JS imports, path strings and names built in code (`ic_${kind}` keeps every `ic_*` file) and lists images, sounds,
fonts, html, css, js and json nobody reaches. Exit 1 when anything is left that is not in `dead-allow.txt`. Unused exports and unused CSS rules are not its job:
the production CI runs aislop (which contains knip). The one-off aislop run on the base copy is in `aislop-baseline.txt`:
`npx --yes aislop@0.13.1 scan <folder>`.

## 3. Style rules (`style/`)

```
node _tools/style/style.mjs G [--save _tools/style-baseline.txt] [--check _tools/style-baseline.txt]
```

stylelint over every css outside `ds/`. A raw colour (hex, rgb(), hsl(), named) is an error (exit 1). Raw font-size, border-radius, box-shadow, drop-shadow,
z-index, durations and `!important` are warnings, counted in a table (property -> count) and per file. `--check` fails when any count went up against the baseline.

## 4. Weight budget (`weight/`)

```
node _tools/weight/weight.mjs G [--runs 3] [--budget _tools/budget.json]
node _tools/weight/weight.mjs G --runs 5 --write-budget _tools/budget.json     # heaviest sample of each number + 5 %
```

Loads `shell/v3.html?secret=1#tgWebAppData=test` and `index.html?secret=1#tgWebAppData=test` (cache off, through the stand-in server) until the wheel is
visible and prints requests and transferred bytes before that moment and in total, by type. Each page is measured `--runs` times (what is counted "before the wheel" depends on the moment it shows): a check uses the lightest sample of each number, a budget is written from the heaviest. Exit 1 when over `budget.json` or when the wheel never shows.

## 5. Pictures (`pics/`)

```
node _tools/pics/pics.mjs G            # rewrite art/<name>.webp from every art/<name>.png that is newer than its WebP
node _tools/pics/pics.mjs G --check    # list them only, exit 1 if any
```

The PNG is the master; the WebP beside it is what pages load: same size in pixels, saved with loss (quality 90, alpha kept exact), about a quarter
of the lossless bytes. Do not resize a WebP: canvas code and the 3-slice frames read the size from the file. Needs `sharp` in the devtools folder.

## Files here

`budget.json` (weight limits), `style-baseline.txt` (warning counts of proto-base), `aislop-baseline.txt` (one aislop scan of proto-base), `dead-allow.txt`.
Known flake of the visual tool: when the machine is busy a frame can come out with a fallback font (once in about eight captures); compare again before believing a text-wide diff.
A scenario step the page no longer offers is skipped and listed at the end of `capture.mjs` ("skipped step"), the frame is then "only in A" in the report.

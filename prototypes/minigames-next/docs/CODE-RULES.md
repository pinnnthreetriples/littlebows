# How code for the game is written

For every session that changes `prototypes/minigames-next`. The game runs inside Telegram on cheap Android phones
(reference: Realme C51, 4 GB, Telegram's LOW class) and on iPhones. Phones must not heat up, battery must not drain,
and the picture must stay sharp. `docs/PIXI-HOWTO.md` describes how Pixi is set up here. This page covers how to write
code and how to prove it works.

## Before writing
- **Check that the tool is current; don't rely on memory.** Before using a Pixi 8 or GSAP API, read its current docs:
  the skill shipped in the package (`node_modules/pixi.js/skills/pixijs/references/`), Context7, or the library's
  source in `node_modules`. Versions are pinned in `package.json`. An option with a wrong name fails silently. When a
  newer, cheaper way exists in the pinned version (a new Pixi feature, a GSAP helper), use it and say so in the PR.
- **Find the cause, not the symptom.** No retries, sleeps, `setTimeout` guesses, or `as never` casts that hide a type
  problem. If a fix only works around something (a browser bug, a test machine), write that in a comment with the
  evidence, or don't merge it.

## In the frame (anything called every frame: `onFrame`, `update`, `step`, ticker callbacks)
- **Allocate nothing:** no `new Point/Matrix/array/object`, no closures, no `[...]`, no template strings. Keep
  objects and reuse them.
- **Build no geometry.** A Graphics is built once; a frame changes only `position/rotation/scale/alpha/tint/visible`.
  `clear()` plus redraw in a frame is forbidden (it re-triangulates on the CPU every draw). A shape that changes every
  frame is a `Mesh` with a fixed `MeshGeometry` whose buffer is updated in place (`src/games/wheel/trailLine.ts`), or a
  set of prebuilt pieces that are turned (`turbo.ts` streaks).
- **Create no tweens in the frame or per pointer event.** Input writes state; the loop follows it. One-off motion is
  a tween started once; a value that chases a target is `gsap.quickTo` or plain approach code in the loop.
- **Upload no textures.** Canvas baking and `CanvasSource.update` happen once and are cached, never in a frame.
- Rest is cheap: the loop draws 30 fps when nothing moves (`setIdle`/`quietFor` in `core/loop.ts`) and nothing while
  hidden. Don't keep a scene at 60 fps without a reason.
- **Hidden is not free.** Pixi walks everything under a container that has moved, hidden children too. A big layer that is
  mostly hidden and stands on something that shakes or zooms is a `Fold` (`src/core/fold.ts`): off the tree while hidden.

## Drawing
- **Masks:** avoid stencil masks (`x.mask = graphics`) on anything drawn often. Each one breaks the batch and adds a
  stencil pass, and on iOS (Metal under ANGLE) it is the most fragile path: the profile rays broke there. Prefer
  geometry cut to shape, a texture with the shape in it, or a layout that needs no clipping.
- **Batching:** keep one atlas per scene, group children by blend mode (all `normal`, then all `add`), and allow no
  more than 16 texture sources in a batch.
- **No blur filters** on objects: glow is an additive sprite. Full-screen filters count against the budget in SPEC §4.
- **Degenerate shapes** (zero/negative width, radius larger than half a side, NaN) are dropped silently by desktop
  Chrome but drawn as long diagonal streaks on iPhone. Clamp sizes before building any shape.
- **Look values** (sizes, durations, colours, eases) live only in `src/design/`. The design guard enforces this; a
  number that is not a look gets `// not-look: <reason>`.
- **Destroy** subtrees with `destroy({ children: true, context: true })`. Every tween on an object dies with it
  (`killTweensOf` or a `gsap.context`). `tests/bot/tweens.spec.ts` fails when a tween outlives its object.

## A new window or screen
Every lag fixed in December 2026 (20 pull requests in four days) was found by the owner's eyes after
the screen was shipped: the rules above were text, and nothing measured an opening. Now two checks do, and a new
window or screen is not done until both know about it.

1. **Nothing is made in the frame it opens.** A baked picture (`smooth`, `sharpPic`), a text, a letter the page has not
   drawn yet, a `Graphics` path, a picture sent to the graphics card: each costs 5–50 ms on a cheap phone. Cut the
   making into steps of a millisecond or two and run them ahead with `src/core/ahead.ts` (`runAhead` in the scene's
   frame, `aheadAtRest` on a resting screen, `drawAhead` for the first drawing). The worked example is
   `src/screens/sheets/sapperRules.ts`: its letters (`warmWord`), its frame and button (`frameSteps`, `lampBakes`), its
   lines, their first drawing and their sending are separate steps; the window is kept between openings (`s.keep`).
   A window opened from the home is kept ready whole by `Spare` (`src/screens/sheets/spare.ts`; the shop of tries, the withdrawal):
   it makes the sheet with its lines while the home rests, gives it to the tap and makes the next one when the words change.
   What every sheet shares (its frame, its button at each of the three widths) is made by `src/screens/atRest.ts` while the
   home rests; a win window is made while the wheel turns (`winDuring`), the chest while the win window waits (`openAhead`).
2. **What it draws stays on the graphics card.** `park` unloads what the screen does not draw: name the window's
   sources to it (`sourcesOf` finds the letter pages too, which have no `.texture`), or its opening sends them again.
3. **Nothing else works under it.** Another queue of steps waits while a window rises or falls; a window does not rise
   in the frames of a screen's own way in (`navBusy()`).
   A scene that lets its picture stand (`setRest`) knows only its own movement: whatever stands over it holds the
   picture drawn with `keepDrawn` (`core/loop.ts`; `Sheet` does it for every sheet). Without it the window shows 4 frames
   a second while every time measured in the frame looks perfect: count the frames **drawn** (`stoodMs` in
   `tests/perf/recorder.ts`), not the ticks.
4. **It rests when hidden**: its tick is taken off, its tweens die with it (`Sheet.keep`, `stopTree`).
5. **Register it** in `tests/perf/openings.ts` with a driver in `tests/bot/open-budget.spec.ts`. The budget of a new
   opening is zero canvases and not a pixel sent while it opens; `tests/unit/openings.test.ts` fails when a file
   that opens a sheet or is a scene is in neither list, and the list of unchecked old ones only shrinks.
6. **Time it** before the pull request: `OPEN_CPU=4 npm run perf:open` (a real graphics card, the processor four
   times slower) prints the longest frame of each opening and fails on a frame over 16.7 ms (`slowFrames`); put the
   line in the pull request. CI does not time: a runner's software drawing says nothing about a phone.
7. **It is opened again while it closes** in its test (0, 50, 150, 300 ms after the closing tap): a window that keeps
   its lines shares them with its next opening, and the one that falls must leave them alone (`Sheet.keep`).

`tests/unit/frame-guard.test.ts` reads every frame function (`frame`, `update`, `step`, `tick`, what is given to
`onFrame`, `tick(` or `ticker.add`) and counts what the section «In the frame» forbids: `new`, array and object
literals, closures, `Graphics` rebuilt, tweens made, pictures baked; and, in a whole file, `.mask =`, `.filters =`,
pixels read back. What was there on 2026-12-21 is in `tests/unit/frame-guard.baseline.json`, which only shrinks:
a new one fails the build. A line that is right as it is gets `// frame-ok: <reason>`, like `// not-look:`. After
taking one out: `UPDATE_FRAME_BASELINE=1 npx vitest run tests/unit/frame-guard.test.ts`.

## Quality levels
- The quality level only changes resolution and effect counts, through tokens in `src/design/` (`quality`, `budget`).
  It never switches an animation off (owner 2026-12-22): a weak phone gets fewer particles, not a still picture
  (`tests/unit/motion.test.ts`, `tests/bot/everywhere.spec.ts`).
  Low stays sharp (resolution 2). Lite is only for phones without WebGL2 or with 2 GB or less. Never make the picture
  blurry to gain speed.

## Prove it
- **Measure before and after, and put both in the PR:**
  - `npm run perf` (load and rest);
  - `?tele=1` or `window.__tele.snapshot()` (frame time, `jsP95`, draw calls);
  - a micro-benchmark of the changed function when the frame numbers are too coarse.
  A change sold as faster needs a number.
- **Same look:** shoot the screen before and after at the same frozen moment (`__probe.freeze`) and compare. The
  owner's approved look does not change unless the owner asks.
- A window or a screen: `OPEN_CPU=4 npm run perf:open` (see «A new window or screen»).
- Tests: vitest, the bot build's Playwright (`tests/bot`, Russian only), and the bot build committed (see AGENTS.md).
  Heavy and parallel runs go on the work PC. A test that fails only there is a flake: find out why instead of
  rerunning until it is green.

## Suggest
When you see something in passing that wastes the phone's work (per-frame rebuilds, needless 60 fps, large textures, a
newer cheaper API) or reads like a hack, don't fix it silently inside an unrelated change. Name it to the owner with
the file, the cost if you measured it, and the fix you propose, as a separate task.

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

## Quality levels
- The quality level only changes resolution and effect counts, through tokens in `src/design/` (`quality`, `budget`).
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
- Tests: vitest, the bot build's Playwright (`tests/bot`, Russian only), and the bot build committed (see AGENTS.md).
  Heavy and parallel runs go on the work PC. A test that fails only there is a flake: find out why instead of
  rerunning until it is green.

## Suggest
When you see something in passing that wastes the phone's work (per-frame rebuilds, needless 60 fps, large textures, a
newer cheaper API) or reads like a hack, don't fix it silently inside an unrelated change. Name it to the owner with
the file, the cost if you measured it, and the fix you propose, as a separate task.

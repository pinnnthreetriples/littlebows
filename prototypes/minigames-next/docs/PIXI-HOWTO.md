# PixiJS 8 here: how we do it

Studied 2026-12-13 from pixijs.com guides, `llms.txt`, the agent skill that ships inside the package
(`node_modules/pixi.js/skills/pixijs/SKILL.md` + `references/`), create-pixi and open-games. Versions are pinned
in `package.json` (pixi.js **8.23.0**, gsap 3.15.1). Before touching a Pixi feature, open the matching file in
`node_modules/pixi.js/skills/pixijs/references/` (the skill's own rule) and run `npm run typecheck`:
Vite does not type-check, and wrong option names fail silently.

## One loop
- `new Application()` then `await app.init({...})` inside an async function (no top-level await).
  Options: `preference: 'webgl'`, `autoStart: false`, `sharedTicker: false`, `antialias: false`,
  `autoDensity: true`, `resolution: min(devicePixelRatio, quality cap)` (never above 2), `powerPreference: 'high-performance'`
  only at Ultra, `backgroundAlpha: 1`.
- The **GSAP ticker is the only `requestAnimationFrame`** (`core/loop.ts`). Each tick: our frame systems
  (particles, time-based loops, telemetry) → `app.render()`. Pixi's `app.ticker` stays stopped; `Ticker.system`
  and `Ticker.shared` are stopped and stepped by hand from the same tick (they drive pointer hover and GC),
  so nothing else owns a rAF. No code outside `core/` calls `requestAnimationFrame` or `render`.
- Motion uses time (`deltaMS`, GSAP seconds), never frame counts.
- Hidden app (`visibilitychange`, Telegram `deactivated`): `gsap.ticker.sleep()`; back: `wake()`.

## Scene graph
- `Container` only holds children; `Sprite`/`Graphics`/`Text` are leaves. `label` names a node.
- A scene's static parts that never change (wheel disc with prizes) → `cacheAsTexture()`; call
  `updateCacheTexture()` after changing them. Moving layers (a whole sheet, a whole scene) → `isRenderGroup: true`.
- Order children by blend mode (`normal…`, then `add…`) – every switch is a draw call.
- At most 16 texture sources per batch: everything of one scene comes from its atlases.
- Hide with `visible = false` (also removes from hit tests). Invisible objects with `onRender` still run it:
  we do not use `onRender`; our loops are registered in `core/loop.ts` and check visibility.
- Destroy subtrees with `destroy({ children: true, context: true })`: without `context: true` Pixi v8 keeps every
  child Graphics' context (CPU and GPU memory leak per rebuilt screen). Never `destroy(true)` on shared atlas textures.
  Textures we create (`generateTexture`, canvases) are destroyed with `texture.destroy(true)`.

## Assets
- `Assets.init({ basePath, manifest, texturePreference: { resolution, format: ['webp','png'] } })` once,
  before any load. Bundles = scenes (`home`, `wheel`, `win`, `chest`, `room`, `shared`). Manifest comes from AssetPack.
- `Texture.from(alias)` only reads the cache: load first. Our `core/assets.ts` counts owners per bundle;
  a bundle is unloaded (`Assets.unloadBundle`) when its last owner leaves and the memory budget asks for it.
- The next scene's bundle is fetched with `Assets.backgroundLoadBundle`; `core/assets.ts` puts a built scene's
  textures on the GPU itself (`upload`, visible parts only: a hidden part goes up with its first draw). A whole
  atlas goes up for one picture, so a picture belongs to the bundle of the scene that shows it.
- AssetPack: source pictures (`art/`, see `docs/ASSETS.md`) are copied at **2× their largest on-screen size**
  (`design/art.ts` holds that size), packed into 2048 atlases at `@2x` and `@1x`, WebP. Pixi picks the
  resolution by quality level. Original files are never edited.
- GC: `gcActive` on, `gcMaxUnusedTime` 60 s (default).

## Text
- `Text` (canvas-rendered, browser shaping – so Arabic and RTL work) for labels that change rarely; fonts load
  through `Assets.load({ src, data: { family } })` or `document.fonts` before the first `Text`.
- `BitmapText` (`BitmapFont.install`, `dynamicFill`) for numbers that tick every frame (counters, timers).
- `style.padding` when a stroke or shadow is clipped. Default fill is black – always set fill from tokens.
- Long and rich text (profile, history, shop, payments) is DOM, styled from the same tokens.

## Particles
- `ParticleContainer` + `Particle`, one atlas source, `dynamicProperties: { position, rotation, vertex, color }`,
  `boundsArea` set. Our own pool, updated from the loop; no tween per particle.

## Input
- `eventMode = 'static'`, `cursor = 'pointer'`, `pointertap` for buttons; `hitArea` on big containers;
  `interactiveChildren = false` where nothing inside listens. Pressed feedback on `pointerdown`.

## Filters
- No blur/glow/drop-shadow filters on objects: glows are sprites (`blendMode: 'add'`). Full-screen filters are
  counted by the telemetry and limited by the budgets in SPEC §4.

## Context loss
- The WebGL renderer restores itself after `webglcontextrestored`. We listen to `webglcontextlost/restored` on
  the canvas only to count it in telemetry, pause the loop while lost and re-bake cached textures after restore.

## Stats
- Pixi has no draw-call counter. `core/telemetry.ts` wraps `drawElements`/`drawArrays`/`drawElementsInstanced`
  of the WebGL context and counts per frame; texture memory is estimated from the sources Pixi tracks.

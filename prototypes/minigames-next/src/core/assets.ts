// Asset bundles with owner counting. A scene says acquire("wheel", "game:wheel") and release(...) when it leaves;
// a bundle without owners stays cached until the texture budget needs the room (then Assets.unloadBundle).
// The next scene's bundle is fetched in the background and uploaded to the GPU before it is shown (no first-frame hitch).
import { Assets, Texture, type Container, type Spritesheet, type TextureSource, type UnresolvedAsset } from "pixi.js";
import { app } from "./app";
import { current as currentQuality } from "./quality";
import { Fold } from "./fold";
import { markLater } from "./later";
import { nextFrame } from "./loop";
import { LATER_SHEETS } from "../design/art";
import { quality as Q } from "../design/tokens";
import list from "virtual:lb-assets";

interface Manifest { bundles: { name: string; assets: UnresolvedAsset[] }[] }
const owners = new Map<string, Set<string>>();
const loaded = new Set<string>();
/** bundles decoded but not on the GPU (fetched ahead, or taken off it): `acquire(…, spread)` puts them up */
const offGpu = new Set<string>();
const order: string[] = []; // least recently released first
let manifest: Manifest;

/** What happens when a bundle a scene asked for cannot be loaded once the game runs (the start reports its own). */
let onLost: ((e: unknown, mild: boolean) => void) | null = null;
export const onBundleLost = (fn: (e: unknown, mild: boolean) => void): void => void (onLost = fn);

export async function initAssets(): Promise<void> {
  const base = new URL("assets/", document.baseURI).href;
  // the list is in the script (tools/asset-list.ts); a copy (Chrome 79 has no structuredClone), `soften` changes it
  manifest = JSON.parse(JSON.stringify(list)) as Manifest;
  soften(manifest);
  for (const b of manifest.bundles) later(b);
  await Assets.init({
    basePath: base,
    manifest,
    texturePreference: { resolution: Q[currentQuality()].artRes, format: ["webp", "png"] },
    loadOptions: { strategy: "retry", retryCount: 3, retryDelay: 400 },
  });
}

/** The level's soft pictures: only their 1x file is offered, so the resolver cannot pick the 2x one. */
function soften(m: Manifest): void {
  const soft = new Set(Q[currentQuality()].soft);
  if (!soft.size) return;
  for (const b of m.bundles)
    for (const a of b.assets) {
      const name = Array.isArray(a.alias) ? a.alias[0] : a.alias;
      if (typeof name === "string" && soft.has(name) && Array.isArray(a.src) && a.src.length > 1) a.src = (a.src as string[]).filter((s) => !s.includes("@2x"));
    }
}
/** «Барабаны» do not wait for the sheets of their rare shows */
const later = (b: Manifest["bundles"][number]): void => {
  if (b.name === "reels") markLater(b.assets, LATER_SHEETS);
};
/** The bundles the start knows nothing of (tools/asset-list.ts LAZY) join the list. */
export async function addLazyBundles(): Promise<void> {
  const more = JSON.parse(JSON.stringify((await import("virtual:lb-assets-lazy")).default)) as Manifest;
  soften(more);
  for (const b of more.bundles) {
    if (manifest.bundles.some((x) => x.name === b.name)) continue;
    manifest.bundles.push(b);
    later(b);
    Assets.addBundle(b.name, b.assets);
  }
}

export const bundles = (): string[] => manifest.bundles.map((b) => b.name);

/** a picture of the sheet that is drawn at very different sizes: the gifts of «ДНИ ПОДРЯД» fly from far away up to the eyes */
const MIPS: Readonly<Record<string, string>> = { streak: "sk_ticket", reels: "rl_wa_rings" };
/** and this one goes on into itself, along and across: the strip the clockwork of «Барабаны» is cut from */
const ENDLESS = "rl_wa_rings";
/** Loads a bundle; the sheet named in MIPS gets its smaller copies on the graphics card: shrunk three times and more without them
 *  a picture's edges come out ragged. */
async function loadBundle(bundle: string, onProgress?: (p: number) => void): Promise<Record<string, unknown>> {
  const res = (await Assets.loadBundle(bundle, onProgress)) as Record<string, unknown>;
  const src = MIPS[bundle] ? Assets.get<Texture | undefined>(MIPS[bundle])?.source : undefined;
  if (src && !src.autoGenerateMipmaps) {
    src.autoGenerateMipmaps = true;
    src.style.maxAnisotropy = 4; // not-look: a picture turned edge-on stays clean
    if (MIPS[bundle] === ENDLESS) src.style.addressMode = "repeat";
  }
  return res;
}
// ---- what nobody waits for comes behind what somebody does ----
// The home fetches the other screens' pictures while it rests, 4 MB of them on a first visit. All at once, they stood in the line before
// «Сапёр» tapped 3 s later: 25 s till its window on a slow net, 7 s without them (measured 2026-12-25).
let hurried = 0;
let held: (() => void)[] = [];
let line: Promise<unknown> = Promise.resolve();
/** The player waits for what `load` brings: nothing new is fetched ahead till it is there */
export async function hurry<T>(load: () => Promise<T>): Promise<T> {
  hurried++;
  try {
    return await load();
  } finally {
    if (!--hurried) {
      const go = held;
      held = [];
      for (const f of go) f();
    }
  }
}
/** Brings the files of these bundles into the memory one by one, after all that stands in the line already and only while the player waits
 *  for nothing. Never rejects: whoever takes the bundle then (`acquire`) asks for what is missing and says so. Who needs one of them at once
 *  does not wait for this: `acquire` does not stand in the line. */
export function behind(...bundles: string[]): Promise<unknown> {
  return (line = line.then(async () => {
    for (const b of bundles) for (const alias of bundleAliases(b)) {
      if (loaded.has(b)) break;
      while (hurried) await new Promise<void>((r) => void held.push(r));
      await Assets.load(alias).catch(() => undefined);
    }
  }));
}
function own(bundle: string, owner: string): Set<string> {
  let set = owners.get(bundle);
  if (!set) owners.set(bundle, (set = new Set()));
  return set.add(owner);
}

/** `spread`: the bundle's pictures go to the GPU one per frame before this resolves (for bundles that arrive while the
 * player is already playing; a bundle fetched ahead or taken off the GPU goes back up the same way). `mild`: the game goes on
 * without it, only who asked is told (the page still starts over once: a new build may have taken the files away); «quiet»: nor does the page. */
export async function acquire(bundle: string, owner: string, onProgress?: (p: number) => void, spread = false, mild: boolean | "quiet" = false): Promise<void> {
  const set = own(bundle, owner);
  const i = order.indexOf(bundle);
  if (i >= 0) order.splice(i, 1);
  await going.get(bundle);
  try {
    if (!loaded.has(bundle)) {
      const res = await hurry(() => loadBundle(bundle, onProgress));
      loaded.add(bundle);
      offGpu.delete(bundle);
      if (spread) spreadOf(bundle, res);
    } else if (spread && offGpu.has(bundle)) {
      offGpu.delete(bundle);
      spreadOf(bundle, (await loadBundle(bundle)) as Record<string, unknown>);
    }
    // its pictures may still be on their way to the GPU for somebody else (the home's preload): a window that did not wait for them
    // sent them in its own first frames («КАК ИГРАТЬ» for a player quick to enter on a slow net, 2026-12-22)
    await spreading.get(bundle);
    if (set.size) stay(bundle, true);
  } catch (e) {
    set.delete(owner);
    if (mild !== "quiet") onLost?.(e, mild);
    throw e;
  }
}

/** Pixi takes a picture off the GPU once it was not drawn for a minute, and its next drawing sends it again in that very frame (the
 *  prize window's sheet, the night slide's sky): what somebody owns stays there. */
function stay(bundle: string, on: boolean): void {
  for (const src of sourcesOf(Assets.get(bundleAliases(bundle)) as Record<string, unknown>)) src.autoGarbageCollect = !on;
}

/** `offGpu`: once nobody owns it, the bundle leaves the GPU at once (its decoded pictures stay, for the next
 * `acquire(…, spread)`): for pictures shown only for a moment, like the way into the secret room. */
export function release(bundle: string, owner: string, offGpuNow = false): void {
  const set = owners.get(bundle);
  if (!set) return;
  set.delete(owner);
  if (set.size > 0) return;
  if (loaded.has(bundle)) stay(bundle, false);
  if (!order.includes(bundle)) order.push(bundle);
  if (offGpuNow && loaded.has(bundle)) {
    for (const src of sourcesOf(Assets.get(bundleAliases(bundle)) as Record<string, unknown>)) src.unload();
    offGpu.add(bundle);
  }
}

/** A decoded picture's pixels given back at once: left to the browser they went when it cared to (13 MiB of «Сапёр» long after him). Only for
 *  what nothing draws again: the graphics card takes a closed one for an empty one and says nothing. */
const closePixels = (pixels: unknown): void => {
  if (typeof ImageBitmap !== "undefined" && pixels instanceof ImageBitmap) pixels.close();
};
/** Takes a bundle out of the memory, its decoded pictures with it. */
async function unload(bundle: string): Promise<void> {
  const pixels = [...sourcesOf(Assets.get(bundleAliases(bundle)) as Record<string, unknown>)].map((s) => [s, s.resource as unknown] as const);
  await Assets.unloadBundle(bundle).catch(() => undefined);
  for (const [src, p] of pixels) if (src.destroyed) closePixels(p);
}
/** The pages of a bundle's sheets that hold nothing but what was painted from once (`painted`: the wheel's glass, rim and hub, all baked
 *  into its own pictures): their decoded pixels are not wanted again, 27 MiB for the day's wheel. A page with one other picture stays. */
export function letGo(bundle: string, painted: (name: string) => boolean): void {
  for (const v of Object.values(Assets.get(bundleAliases(bundle)) as Record<string, Partial<Spritesheet> | null>))
    for (const sheet of v?.textures ? [v, ...(v.linkedSheets ?? [])] : [])
      if (Object.keys(sheet.textures!).every(painted)) closePixels(sheet.textureSource!.resource);
}

/** A scene's own pictures, when it closes: off the GPU and out of the memory (they come back from the browser's cache). */
export function drop(bundle: string, owner: string): void {
  release(bundle, owner, true);
  if (owners.get(bundle)?.size || !loaded.has(bundle)) return;
  order.splice(order.indexOf(bundle), 1);
  loaded.delete(bundle);
  offGpu.delete(bundle);
  going.set(bundle, unload(bundle).then(() => void going.delete(bundle)));
}
/** bundles on their way out: who wants one back waits for that */
const going = new Map<string, Promise<void>>();

/** Frees bundles nobody owns, oldest first, until `keep` of them remain. */
export async function trim(keep = 2): Promise<void> {
  while (order.length > keep) {
    const b = order.shift()!;
    if (owners.get(b)?.size) continue;
    await unload(b);
    loaded.delete(b);
  }
}

/** Fetches a bundle in the background after `delayS` and puts its pictures on the GPU one per frame, so neither the
 * decoding nor the upload lands in one long frame while the player watches or taps. It is owned from then on. */
export function preload(bundle: string, delayS = 0, also: string[] = []): void {
  if (loaded.has(bundle)) return;
  const go = async () => {
    await behind(bundle);
    if (loaded.has(bundle)) return;
    const res = (await loadBundle(bundle)) as Record<string, unknown>;
    loaded.add(bundle);
    own(bundle, "preload");
    stay(bundle, true);
    await spreadOf(bundle, res, also);
  };
  if (delayS > 0) setTimeout(() => void go().catch(() => undefined), delayS * 1000);
  else void go().catch(() => undefined);
}

/** Fetches and decodes a bundle in the background, without putting it on the GPU: that waits for its owner's
 * `acquire(…, spread)` or `warm`, so the screen that fetches it carries no texture memory for it. Rejects when it did not come;
 * nothing is reported then: whoever needs it asks again with `acquire`, which does report. */
export async function fetchAhead(bundle: string): Promise<void> {
  await behind(bundle);
  if (loaded.has(bundle)) return;
  await loadBundle(bundle);
  if (loaded.has(bundle)) return;
  loaded.add(bundle);
  offGpu.add(bundle);
}

/** bundles whose pictures are going to the GPU now, one per frame: who acquires one waits for the frame after the last */
const spreading = new Map<string, Promise<void>>();
function spreadOf(bundle: string, res: Record<string, unknown>, also?: string[]): Promise<void> {
  const p = spreadUpload(res, also).then(nextFrame).finally(() => {
    if (spreading.get(bundle) === p) spreading.delete(bundle);
  });
  spreading.set(bundle, p);
  return p;
}
/** The texture sources of a loaded bundle, uploaded one per frame: its spritesheets, and of its single pictures only
 * those named in `also` (a big picture the scene may never show, the room's sky, stays off the GPU until it is). */
async function spreadUpload(res: Record<string, unknown> | undefined, also: string[] = []): Promise<void> {
  for (const src of sourcesOf(res, also)) {
    if (!src.resource) continue; // a sheet that comes later (core/later.ts)
    await nextFrame();
    putOnGpu(src);
  }
}
/** A bundle's texture sources: its spritesheets, and of its single pictures those named in `also` (all with `true`) */
function sourcesOf(res: Record<string, unknown> | undefined, also: string[] | true = true): Set<TextureSource> {
  const seen = new Set<TextureSource>();
  for (const [alias, v] of Object.entries(res ?? {})) {
    const single = also === true || also.some((a) => alias.includes(a));
    const src = v instanceof Texture ? (single ? v.source : null) : (v as { textureSource?: TextureSource } | null)?.textureSource;
    if (src && !seen.has(src)) seen.add(src);
  }
  return seen;
}
/** The aliases of a bundle's entries, as the manifest lists them (the keys `Assets.get` takes for a whole bundle) */
const bundleAliases = (bundle: string): string[] =>
  (manifest.bundles.find((b) => b.name === bundle)?.assets ?? []).map((a) => (Array.isArray(a.alias) ? a.alias[0] : a.alias) as string);

// A spin can be preparing both its crystal ball and the chest page. They share one turn per frame.
let lastPicture = Promise.resolve();
function nextPicture(): Promise<void> {
  lastPicture = lastPicture.then(nextFrame);
  return lastPicture;
}

/** Uploads a built scene's textures before it is first shown (only what is shown: a hidden part goes up with its
 *  first draw, so the home does not carry the stand's pictures it never draws). `spread`: one picture a frame, for a scene made ready
 *  under a motion that goes on (the way into the room sent 7 megapixels in the frame of the tap); a change of scenes waits for
 *  its pictures under the cover, there every frame would only make it longer. */
export async function upload(root: Container, spread = false): Promise<void> {
  const seen = new Set<TextureSource>();
  const walk = (c: Container): void => {
    if (!c.visible) return;
    const src = (c as { texture?: Texture }).texture?.source;
    if (src) seen.add(src);
    for (const k of c.children) walk(k as Container);
  };
  walk(root);
  for (const src of seen) {
    // what was parked goes back one per frame: the screen before it still stands and must not stop
    if (parked.delete(src) || (spread && !onGpu(src))) await nextPicture();
    putOnGpu(src);
  }
}
/** All that is under `c`, what a hidden layer keeps off the tree too (core/fold.ts) */
const kidsOf = (c: Container): readonly Container[] => (c instanceof Fold ? c.all : c.children);
/** What `root` has parked in its hidden parts still (`upload` brings what shows), a picture a step: the home's day behind the night slide
 *  would go back all at once (4 pictures, 4 Mpx) under the finger that turns to it. */
export function parkedIn(root: Container): (() => void)[] {
  const steps: (() => void)[] = [];
  const walk = (c: Container): void => {
    const src = (c as { texture?: Texture }).texture?.source;
    if (src && parked.delete(src)) steps.push(() => putOnGpu(src));
    for (const k of kidsOf(c)) walk(k);
  };
  walk(root);
  return steps;
}
/** pictures of the screen under the present one, off the GPU until that screen comes back (`upload`) */
const parked = new Set<TextureSource>();
/** a big picture's side at one pixel a point: Lite loads and draws the pictures so, a quarter of the pixels the other levels have in the same ones */
const PARK_SIDE = 256;
/** A screen that stands over another built one (the game over the home) takes the GPU for itself: the big pictures that
 *  neither it nor `keep` (sources it is going to show, whole bundles by name) needs go off it. Their pixels stay in the memory.
 *  `of`: only what this one draws, a screen that has just closed and stays built. */
export function park(root: Container, keep: { sources?: TextureSource[]; bundles?: string[] } = {}, of?: Container): void {
  const stay = new Set<TextureSource>(keep.sources);
  for (const b of keep.bundles ?? []) if (loaded.has(b)) for (const s of sourcesOf(Assets.get(bundleAliases(b)) as Record<string, unknown>)) stay.add(s);
  const walk = (c: Container, to: Set<TextureSource>): void => {
    const src = (c as { texture?: Texture }).texture?.source;
    if (src) to.add(src);
    for (const k of kidsOf(c)) walk(k, to);
  };
  walk(root, stay);
  const theirs = of && new Set<TextureSource>();
  if (theirs) walk(of, theirs);
  const all = (app.renderer.texture as unknown as { managedTextures?: readonly TextureSource[] }).managedTextures ?? [];
  // a picture without a resource was drawn on the GPU itself: it would not come back
  const big = (PARK_SIDE * Q[currentQuality()].artRes) ** 2;
  const off = [...all].filter((s) => s && !stay.has(s) && (!theirs || theirs.has(s)) && s.resource && s.pixelWidth * s.pixelHeight >= big);
  for (const s of off) {
    parked.add(s);
    s.unload();
  }
}
// Pictures go to the GPU at once, here and now (not through Pixi's prepare queue: that one waits for its own frame
// ticker, which a hidden page does not run, and could later touch a picture the scene had already destroyed).
function putOnGpu(src: TextureSource): void {
  if (src.destroyed) return;
  try {
    (app.renderer.texture as unknown as { initSource(s: TextureSource): void }).initSource(src);
  } catch {
    /* it goes up with its first draw instead */
  }
}
const onGpu = (src: TextureSource): boolean => Object.keys(src._gpuData).length > 0;
export { spreadUpload };

/** Pictures used now and then (the turbo's sheet): `warm` puts them on the GPU before they show (no hitch when they
 * appear), `cool` takes them off again (their pixels stay loaded, so the next `warm` is quick). */
export function warm(sources: TextureSource[]): void {
  for (const s of sources) putOnGpu(s);
}
/** `warm` under a motion that goes on: one picture a frame, for as long as they are `wanted` */
export async function warmSpread(sources: TextureSource[], wanted = (): boolean => true): Promise<void> {
  for (const s of sources) {
    if (onGpu(s)) continue;
    await nextPicture();
    if (!wanted()) return;
    putOnGpu(s);
  }
}
export function cool(sources: TextureSource[]): void {
  for (const s of sources) if (!s.destroyed) s.unload();
}

/** A texture by its alias (an atlas frame or a single picture); throws on a typo so a missing picture is loud. */
export function tex(alias: string): Texture {
  const t = Assets.get<Texture>(alias);
  if (!t) throw new Error(`texture not loaded: ${alias}`);
  return t;
}
export const has = (alias: string): boolean => !!Assets.get(alias);
export const isLoaded = (b: string): boolean => loaded.has(b);

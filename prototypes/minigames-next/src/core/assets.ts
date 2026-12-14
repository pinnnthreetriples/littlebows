// Asset bundles with owner counting. A scene says acquire("wheel", "game:wheel") and release(...) when it leaves;
// a bundle without owners stays cached until the texture budget needs the room (then Assets.unloadBundle).
// The next scene's bundle is fetched in the background and uploaded to the GPU before it is shown (no first-frame hitch).
import { Assets, Texture, type Container, type TextureSource, type UnresolvedAsset } from "pixi.js";
import { app } from "./app";
import { current as currentQuality } from "./quality";
import { nextFrame } from "./loop";
import { quality as Q } from "../design/tokens";

interface Manifest { bundles: { name: string; assets: UnresolvedAsset[] }[] }
const owners = new Map<string, Set<string>>();
const loaded = new Set<string>();
const order: string[] = []; // least recently released first
let manifest: Manifest;

export async function initAssets(): Promise<void> {
  const base = new URL("assets/", document.baseURI).href;
  manifest = (await (await fetch(base + "manifest.json")).json()) as Manifest;
  await Assets.init({
    basePath: base,
    manifest,
    texturePreference: { resolution: Q[currentQuality()].artRes, format: ["webp", "png"] },
    loadOptions: { strategy: "retry", retryCount: 3, retryDelay: 400 },
  });
}

export const bundles = (): string[] => manifest.bundles.map((b) => b.name);

/** `spread`: the bundle's pictures go to the GPU one per frame before this resolves (for bundles that arrive while the
 * player is already playing). */
export async function acquire(bundle: string, owner: string, onProgress?: (p: number) => void, spread = false): Promise<void> {
  let set = owners.get(bundle);
  if (!set) owners.set(bundle, (set = new Set()));
  set.add(owner);
  const i = order.indexOf(bundle);
  if (i >= 0) order.splice(i, 1);
  if (!loaded.has(bundle)) {
    const res = (await Assets.loadBundle(bundle, onProgress)) as Record<string, unknown>;
    loaded.add(bundle);
    if (spread) await spreadUpload(res);
  }
}

export function release(bundle: string, owner: string): void {
  const set = owners.get(bundle);
  if (!set) return;
  set.delete(owner);
  if (set.size === 0 && !order.includes(bundle)) order.push(bundle);
}

/** Frees bundles nobody owns, oldest first, until `keep` of them remain. */
export async function trim(keep = 2): Promise<void> {
  while (order.length > keep) {
    const b = order.shift()!;
    if (owners.get(b)?.size) continue;
    await Assets.unloadBundle(b);
    loaded.delete(b);
  }
}

/** Fetches a bundle in the background after `delayS` and puts its pictures on the GPU one per frame, so neither the
 * decoding nor the upload lands in one long frame while the player watches or taps. */
export function preload(bundle: string, delayS = 0, also: string[] = []): void {
  if (loaded.has(bundle)) return;
  const go = async () => {
    if (loaded.has(bundle)) return;
    const res = (await Assets.loadBundle(bundle)) as Record<string, unknown>;
    loaded.add(bundle);
    await spreadUpload(res, also);
  };
  if (delayS > 0) setTimeout(() => void go().catch(() => undefined), delayS * 1000);
  else void go().catch(() => undefined);
}

/** The texture sources of a loaded bundle, uploaded one per frame: its spritesheets, and of its single pictures only
 * those named in `also` (a big picture the scene may never show, the room's sky, stays off the GPU until it is). */
async function spreadUpload(res: Record<string, unknown> | undefined, also: string[] = []): Promise<void> {
  const seen = new Set<TextureSource>();
  for (const [alias, v] of Object.entries(res ?? {})) {
    const src = v instanceof Texture ? (also.some((a) => alias.includes(a)) ? v.source : null) : (v as { textureSource?: TextureSource } | null)?.textureSource;
    if (src && !seen.has(src)) seen.add(src);
  }
  for (const src of seen) {
    await nextFrame();
    putOnGpu(src);
  }
}

/** Uploads a built scene's textures before it is first shown (only what is shown: a hidden part goes up with its
 *  first draw, so the home does not carry the stand's pictures it never draws). */
export async function upload(root: Container): Promise<void> {
  const seen = new Set<TextureSource>();
  const walk = (c: Container): void => {
    if (!c.visible) return;
    const src = (c as { texture?: Texture }).texture?.source;
    if (src) seen.add(src);
    for (const k of c.children) walk(k as Container);
  };
  walk(root);
  for (const src of seen) putOnGpu(src);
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
export { spreadUpload };

/** Pictures used now and then (the turbo's sheet): `warm` puts them on the GPU before they show (no hitch when they
 * appear), `cool` takes them off again (their pixels stay loaded, so the next `warm` is quick). */
export function warm(sources: TextureSource[]): void {
  for (const s of sources) putOnGpu(s);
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
export const ownersOf = (b: string): number => owners.get(b)?.size ?? 0;
export const isLoaded = (b: string): boolean => loaded.has(b);

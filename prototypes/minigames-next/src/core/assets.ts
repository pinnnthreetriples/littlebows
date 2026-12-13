// Asset bundles with owner counting. A scene says acquire("wheel", "game:wheel") and release(...) when it leaves;
// a bundle without owners stays cached until the texture budget needs the room (then Assets.unloadBundle).
// The next scene's bundle is fetched in the background and uploaded to the GPU before it is shown (no first-frame hitch).
import { Assets, Texture, type Container, type UnresolvedAsset } from "pixi.js";
import { app } from "./app";
import { current as currentQuality } from "./quality";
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

export async function acquire(bundle: string, owner: string, onProgress?: (p: number) => void): Promise<void> {
  let set = owners.get(bundle);
  if (!set) owners.set(bundle, (set = new Set()));
  set.add(owner);
  const i = order.indexOf(bundle);
  if (i >= 0) order.splice(i, 1);
  if (!loaded.has(bundle)) {
    await Assets.loadBundle(bundle, onProgress);
    loaded.add(bundle);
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

export function preload(bundle: string): void {
  if (!loaded.has(bundle)) Assets.backgroundLoadBundle(bundle);
}

/** Uploads a built scene's textures before it is first shown. */
export async function upload(root: Container): Promise<void> {
  await app.renderer.prepare.upload(root);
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

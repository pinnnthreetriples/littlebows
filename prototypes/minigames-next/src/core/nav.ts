// Navigation: ONE history for everything (sheets → modals → scenes) and Telegram's BackButton. A scene is a Pixi
// container (and/or a DOM screen) with enter/leave; changing scenes is one shared transition, never a page load.
import gsap from "gsap";
import type { Container } from "pixi.js";
import { ease, time, type BudgetKind } from "../design/tokens";
import { shellLook } from "../design/parts/shell";
import { layers } from "./app";
import { setScene } from "./telemetry";
import { backButton, haptic } from "./telegram";
import { nextFrame, setRenderPaused } from "./loop";
import { upload } from "./assets";

export interface Scene {
  id: string;
  budget: BudgetKind;
  /** the Pixi part (null for a DOM-only screen) */
  root: Container | null;
  /** a DOM screen that covers the whole canvas (the canvas then stops drawing) */
  dom?: HTMLElement | null;
  /** builds what it needs; may load bundles. Called before the transition starts. */
  prepare?(params?: unknown): Promise<void>;
  enter(params?: unknown): void;
  /** the scene left the screen (its timelines stop); it may stay built for a fast return */
  leave(): void;
  dispose?(): void;
}

interface Entry { kind: "scene" | "modal" | "sheet"; id: string; close: () => void }
const stack: Entry[] = [];
const scenes = new Map<string, Scene>();
let active: Scene | null = null;
let busy = false;

export function register(s: Scene): void {
  scenes.set(s.id, s);
}
export const activeScene = (): Scene | null => active;
export const depth = (): number => stack.length;
export const top = (): Entry | undefined => stack[stack.length - 1];

function syncBack(): void {
  backButton(stack.length > 1, () => back());
}

/** Opens a sheet or a modal on top; `close` is what Back does to it. */
export function pushOverlay(kind: "modal" | "sheet", id: string, close: () => void): void {
  stack.push({ kind, id, close });
  syncBack();
}
/** The overlay closed itself (its own close button): drop it from the history. */
export function popOverlay(id: string): void {
  const i = stack.map((e) => e.id).lastIndexOf(id);
  if (i >= 0) stack.splice(i, 1);
  syncBack();
}

async function swap(to: Scene, params?: unknown): Promise<void> {
  const from = active;
  await to.prepare?.(params);
  if (to.root && !to.root.parent) layers.scene.addChild(to.root);
  if (to.root) {
    to.root.visible = true;
    to.root.alpha = 0;
  }
  if (to.dom) {
    to.dom.hidden = false;
    to.dom.style.opacity = "0";
  }
  // everything the scene shows goes to the GPU before its entrance starts (the upload is not a hitch inside it)
  if (to.root) {
    await upload(to.root).catch(() => undefined);
    await nextFrame();
  }
  to.enter(params);
  active = to;
  setScene(to.id);
  const S = shellLook.nav;
  const tl = gsap.timeline();
  if (from?.root) tl.to(from.root, { alpha: 0, duration: time.sceneOut, ease: ease.in }, 0);
  if (from?.dom) tl.to(from.dom, { opacity: 0, duration: time.sceneOut, ease: ease.in }, 0);
  if (to.root) tl.fromTo(to.root.scale, { x: S.sceneInScale, y: S.sceneInScale }, { x: S.sceneRestScale, y: S.sceneRestScale, duration: time.sceneIn, ease: ease.out }, time.sceneOut * S.inAtK);
  if (to.root) tl.to(to.root, { alpha: 1, duration: time.sceneIn, ease: ease.out }, time.sceneOut * S.inAtK);
  if (to.dom) tl.to(to.dom, { opacity: 1, duration: time.sceneIn, ease: ease.out }, time.sceneOut * S.inAtK);
  await tl;
  if (from && from !== to) {
    from.leave();
    if (from.root) from.root.visible = false;
    if (from.dom) from.dom.hidden = true;
  }
  // a DOM screen over everything: the canvas has nothing visible to draw
  setRenderPaused(!!to.dom && !to.root);
}

/** Goes to a scene (pushes it). */
export async function go(id: string, params?: unknown): Promise<void> {
  const s = scenes.get(id);
  if (!s || busy || s === active) return;
  busy = true;
  try {
    const prev = active;
    stack.push({ kind: "scene", id, close: () => void backTo(prev?.id ?? "home") });
    syncBack();
    await swap(s, params);
  } finally {
    busy = false;
  }
}

/** Replaces the whole history with one scene (the start, a reset). */
export async function root(id: string, params?: unknown): Promise<void> {
  const s = scenes.get(id);
  if (!s) throw new Error(`no scene ${id}`);
  stack.length = 0;
  stack.push({ kind: "scene", id, close: () => {} });
  syncBack();
  await swap(s, params);
}

async function backTo(id: string): Promise<void> {
  const s = scenes.get(id);
  if (!s || busy) return;
  busy = true;
  try {
    await swap(s);
  } finally {
    busy = false;
  }
}

/** Back: closes the topmost sheet/modal, else leaves the scene. The root scene ignores it. */
export function back(): void {
  if (stack.length <= 1 || busy) return;
  const e = stack.pop()!;
  syncBack();
  haptic("press");
  e.close();
}

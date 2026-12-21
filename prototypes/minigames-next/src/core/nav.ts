// Navigation: ONE history for everything (sheets → modals → scenes) and Telegram's BackButton. A scene is a Pixi
// container (and/or a DOM screen) with enter/leave; changing scenes is one shared transition, never a page load.
import gsap from "gsap";
import type { Container } from "pixi.js";
import { ease, time } from "../design/tokens";
import { shellLook } from "../design/parts/shell";
import { layers } from "./app";
import { setScene } from "./telemetry";
import { backButton, haptic } from "./telegram";
import { nextFrame, setRenderPaused } from "./loop";
import { upload } from "./assets";
import { layout } from "./viewport";

export interface Scene {
  id: string;
  /** the Pixi part (null for a DOM-only screen) */
  root: Container | null;
  /** a DOM screen that covers the whole canvas (the canvas then stops drawing) */
  dom?: HTMLElement | null;
  /** builds what it needs; may load bundles. Called before the transition starts. */
  prepare?(params?: unknown): Promise<void>;
  enter(params?: unknown): void;
  /** the scene left the screen (its timelines stop); it may stay built for a fast return */
  leave(): void;
  /** its own way out to another scene (the room's way home), instead of the shared transition */
  outro?(to: Scene): Show | null;
  dispose?(): void;
}

/** A scene change the caller draws itself: it gets both roots (the new one built, on the GPU, entered, at alpha 0)
 *  and resolves when the old one may be hidden. */
export type Show = (from: Container | null, to: Container | null) => Promise<void>;

interface Entry { kind: "scene" | "modal" | "sheet"; id: string; close: () => void }
const stack: Entry[] = [];
const scenes = new Map<string, Scene>();
let active: Scene | null = null;
let busy = false;
let shown: ((id: string) => void) | null = null;
/** Told the id of every scene that comes on screen (the analytics' scene_view, services/events.ts). */
export const onSceneShown = (fn: (id: string) => void): void => void (shown = fn);

export function register(s: Scene): void {
  scenes.set(s.id, s);
}

/** A scene whose code is a piece of its own, fetched the first time it is prepared (or ahead, by `fetch`): the start does not
 *  download or run what the first screen does not show. A piece that cannot come fails its prepare like any other
 *  (vite:preloadError: main.ts starts the page over). */
export function lazy(id: string, load: () => Promise<Scene>): Scene & { fetch(): Promise<Scene> } {
  let s: Scene | null = null;
  let coming: Promise<Scene> | null = null;
  const fetch = (): Promise<Scene> => (coming ??= load().then((x) => (s = x), (e: unknown) => {
    coming = null;
    throw e;
  }));
  return {
    id,
    get root() {
      return s?.root ?? null;
    },
    get dom() {
      return s?.dom ?? null;
    },
    fetch,
    async prepare(params) {
      await (await fetch()).prepare?.(params);
    },
    enter: (params) => s?.enter(params),
    leave: () => s?.leave(),
    outro: (to) => s?.outro?.(to) ?? null,
    dispose: () => s?.dispose?.(),
  };
}
export const activeScene = (): Scene | null => active;
export const depth = (): number => stack.length;
/** a scene change is under way (its transition still plays): a new one would be refused */
export const navBusy = (): boolean => busy;
export const top = (): Entry | undefined => stack[stack.length - 1];

function syncBack(): void {
  backButton(stack.length > 1, () => back());
}

// The browser's own Back (a desktop browser, Android's back gesture outside Telegram) walks the same history. While
// anything is open over the first scene, the browser holds ONE extra entry at the SAME address (the page never changes):
// its Back lands on the entry under it, and that is turned into one step back here; the extra entry is laid again while
// more is open. When the app is back at its first scene, the extra entry is taken away.
let dropping = 0;
/** Backs asked for while a scene was changing; taken when it is done */
let pendingBack = 0;
function takePending(): void {
  if (!pendingBack) return;
  pendingBack--;
  queueMicrotask(() => back());
}
const guarded = (): boolean => (history.state as { lbGuard?: number } | null)?.lbGuard === 1;
function syncBrowser(): void {
  if (dropping) return;
  if (stack.length > 1 && !guarded()) history.pushState({ lbGuard: 1 }, "");
  else if (stack.length <= 1 && guarded()) {
    dropping++;
    history.back();
  }
}
addEventListener("popstate", () => {
  if (dropping) {
    dropping--;
    return syncBrowser();
  }
  // forward onto the extra entry, or nothing open: nothing to do
  if (guarded() || stack.length <= 1) return syncBrowser();
  // a Back during a scene change is kept and taken once the change is done (not lost)
  if (busy) pendingBack++;
  else back(true);
  syncBrowser();
});

/** Opens a sheet or a modal on top; `close` is what Back does to it. */
export function pushOverlay(kind: "modal" | "sheet", id: string, close: () => void): void {
  stack.push({ kind, id, close });
  syncBrowser();
  syncBack();
}
/** The overlay closed itself (its own close button): drop it from the history. */
export function popOverlay(id: string): void {
  const i = stack.map((e) => e.id).lastIndexOf(id);
  if (i >= 0) stack.splice(i, 1);
  syncBrowser();
  syncBack();
}

/** Builds a scene and puts it on the GPU ahead of its transition (a transition that must not wait for it). */
export async function ready(id: string, params?: unknown): Promise<void> {
  const s = scenes.get(id);
  if (!s) return;
  await s.prepare?.(params);
  if (s.root) await upload(s.root).catch(() => undefined);
}

async function swap(to: Scene, params?: unknown, show?: Show | null): Promise<void> {
  const from = active;
  if (from?.root && from !== to) from.root.interactiveChildren = false;
  await to.prepare?.(params);
  if (to.root && !to.root.parent) {
    // each scene owns its RenderGroup and batcher: fading/scaling a scene updates one GPU uniform instead of rebuilding
    // a shared index/vertex buffer across both scenes during rapid transitions
    to.root.isRenderGroup = true;
    layers.scene.addChild(to.root);
  }
  if (to.root) {
    to.root.visible = true;
    to.root.renderable = false;
    to.root.alpha = 0;
    to.root.interactiveChildren = true;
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
  shown?.(to.id);
  const S = shellLook.nav;
  if (show) {
    if (to.root) to.root.renderable = true;
    await show(from?.root ?? null, to.root);
  } else {
    const tl = gsap.timeline();
    if (from?.root) {
      tl.to(from.root, {
        alpha: 0,
        duration: time.sceneOut,
        ease: ease.in,
        onComplete: () => {
          if (from.root && from !== to) from.root.visible = false;
        },
      }, 0);
    }
    if (from?.dom) tl.to(from.dom, { opacity: 0, duration: time.sceneOut, ease: ease.in }, 0);
    if (to.root) {
      // the scene settles about the screen's middle (about its corner the whole page slid up and left as it came)
      const r = to.root, l = layout();
      const centre = (): void => void r.position.set((l.width / 2) * (1 - r.scale.x), (l.height / 2) * (1 - r.scale.y));
      r.scale.set(S.sceneInScale);
      centre();
      const at = from ? time.sceneOut * S.inAtK : 0;
      tl.to(r.scale, { x: S.sceneRestScale, y: S.sceneRestScale, duration: time.sceneIn, ease: ease.out, onStart: () => { r.renderable = true; centre(); }, onUpdate: centre }, at);
      tl.to(r, { alpha: 1, duration: time.sceneIn, ease: ease.out }, at);
    }
    if (to.dom) tl.to(to.dom, { opacity: 1, duration: time.sceneIn, ease: ease.out }, from ? time.sceneOut * S.inAtK : 0);
    await tl;
    if (to.root) {
      to.root.renderable = true;
      to.root.scale.set(S.sceneRestScale);
      to.root.position.set(0, 0);
      to.root.alpha = 1;
    }
  }
  if (from && from !== to) {
    from.leave();
    if (from.root) {
      from.root.visible = false;
      from.root.interactiveChildren = true;
    }
    if (from.dom) from.dom.hidden = true;
  }
  // a DOM screen over everything: the canvas has nothing visible to draw
  setRenderPaused(!!to.dom && !to.root);
}

/** Goes to a scene (pushes it). */
export async function go(id: string, params?: unknown, show?: Show): Promise<void> {
  const s = scenes.get(id);
  if (!s || busy || s === active) return;
  busy = true;
  try {
    const prev = active;
    stack.push({ kind: "scene", id, close: () => void backTo(prev?.id ?? "home") });
    syncBrowser();
    syncBack();
    await swap(s, params, show);
  } finally {
    busy = false;
    takePending();
  }
}

/** Replaces the whole history with one scene (the start, a reset). */
export async function root(id: string, params?: unknown): Promise<void> {
  const s = scenes.get(id);
  if (!s) throw new Error(`no scene ${id}`);
  stack.length = 0;
  stack.push({ kind: "scene", id, close: () => {} });
  syncBrowser();
  syncBack();
  await swap(s, params);
}

async function backTo(id: string): Promise<void> {
  const s = scenes.get(id);
  if (!s || busy) return;
  busy = true;
  try {
    await swap(s, undefined, active?.outro?.(s));
  } finally {
    busy = false;
    takePending();
  }
}

/** Back: closes the topmost sheet/modal, else leaves the scene. The root scene ignores it. */
export function back(fromBrowser = false): void {
  if (stack.length <= 1 || busy) return;
  const e = stack.pop()!;
  syncBack();
  haptic("press");
  e.close();
  // the browser's Back already took its entry; a step back taken here takes it away when nothing is left open
  if (!fromBrowser) syncBrowser();
}

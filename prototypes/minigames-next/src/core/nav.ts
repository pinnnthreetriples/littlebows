// Navigation: ONE history for everything (sheets → modals → scenes) and Telegram's BackButton. A scene is a Pixi
// container (and/or a DOM screen) with enter/leave; changing scenes is one shared transition, never a page load.
import gsap from "gsap";
import { Sprite, Texture, type Container } from "pixi.js";
import { ease, palette, role, time, touch } from "../design/tokens";
import { shellLook } from "../design/parts/shell";
import { layers } from "./app";
import { setScene } from "./telemetry";
import { endShow, musicAt, sfx, soundFor } from "./sound";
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
  /** the music is quieter here than on the home */
  softMusic?: boolean;
  /** builds what it needs; may load bundles. Called before the transition starts. */
  prepare?(params?: unknown): Promise<void>;
  enter(params?: unknown): void;
  /** the scene left the screen (its timelines stop); it may stay built for a fast return */
  leave(): void;
  /** its own way out to another scene (the room's way home), instead of the shared transition */
  outro?(to: Scene): Show | null;
  /** Back does not leave the scene now (its wheel turns for a key already spent) */
  holdsBack?(): boolean;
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
    get softMusic() {
      return s?.softMusic;
    },
    fetch,
    async prepare(params) {
      await (await fetch()).prepare?.(params);
    },
    enter: (params) => s?.enter(params),
    leave: () => s?.leave(),
    outro: (to) => s?.outro?.(to) ?? null,
    holdsBack: () => s?.holdsBack?.() ?? false,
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
/** What was asked for while a scene was changing (a Back, a way to another scene): not lost, done in turn once the change
 *  is over. One that changes nothing (a Back on the first scene, a way to the scene already shown) is passed over at once,
 *  so none of them waits to undo a later change. */
interface Asked { run: () => void; /** a way in, replaced by a later one: its caller is let go */ drop?: () => void }
const pending: Asked[] = [];
const BACK: Asked = { run: () => back() };
/** a Back is kept no more times than there are steps back now */
function holdBack(): void {
  if (pending.filter((p) => p === BACK).length < stack.length - 1) pending.push(BACK);
}
function takePending(): void {
  queueMicrotask(() => {
    while (!busy && pending.length) pending.shift()!.run();
  });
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
  if (busy) holdBack();
  else back(true);
  syncBrowser();
});

/** Opens a sheet or a modal on top; `close` is what Back does to it. */
export function pushOverlay(kind: "modal" | "sheet", id: string, close: () => void): void {
  stack.push({ kind, id, close });
  syncBrowser();
  syncBack();
}
function forget(id: string): void {
  const i = stack.map((e) => e.id).lastIndexOf(id);
  if (i >= 0) stack.splice(i, 1);
}
/** The overlay closed itself (its own close button): drop it from the history. */
export function popOverlay(id: string): void {
  forget(id);
  syncBrowser();
  syncBack();
}

/** Builds a scene and puts it on the GPU, a picture a frame, ahead of its transition (a transition that must not wait for it). */
export async function ready(id: string, params?: unknown): Promise<void> {
  const s = scenes.get(id);
  if (!s) return;
  // A portal can still be cancelled after preparation. Keep its sounds warm for the bank's grace period only.
  const heard = soundFor(id);
  soundFor(heard);
  await s.prepare?.(params);
  if (s.root) await upload(s.root, true).catch(() => undefined);
}

/** The cover a scene change passes through: one sprite of the page's colour over the scenes, on screen only while a scene
 *  changes. */
let veil: Sprite | null = null;
function cover(): Sprite {
  if (!veil) {
    veil = new Sprite({ texture: Texture.WHITE, label: "navVeil", eventMode: "none" });
    veil.tint = palette[role.pageBg];
  }
  const l = layout();
  veil.setSize(l.width, l.height);
  veil.alpha = 0;
  veil.visible = true;
  // over every scene, also one added after it was made
  layers.scene.addChild(veil);
  return veil;
}

/** The entering scene's settle: it starts a little larger and comes to rest about the screen's middle. */
function settle(r: Container, tl: gsap.core.Timeline, at: number): void {
  const S = shellLook.nav, l = layout();
  const centre = (): void => void r.position.set((l.width / 2) * (1 - r.scale.x), (l.height / 2) * (1 - r.scale.y));
  r.scale.set(S.sceneInScale);
  centre();
  tl.to(r.scale, { x: S.sceneRestScale, y: S.sceneRestScale, duration: time.sceneIn, ease: ease.out, onStart: () => { r.renderable = true; centre(); }, onUpdate: centre }, at);
}

/** The shared change from one scene to another. The two are never on the screen together and only one thing changes at a
 *  time: the cover comes over the old scene (which stands still under it), the old one is put away and the new one put in
 *  whole under the cover, then the cover goes off it while it settles. A cross-fade of the two showed each through the
 *  other (the wheel through the profile's cards) and dimmed the page below both of them half-way. */
async function through(from: Scene, to: Scene): Promise<void> {
  // (a DOM screen alone had stopped the canvas: it draws the cover and the new scene again)
  if (to.root) setRenderPaused(false);
  const v = cover();
  const inTl = gsap.timeline();
  if (from.root) inTl.to(v, { alpha: 1, duration: time.sceneOut, ease: ease.in }, 0);
  // a DOM screen is over the canvas: it goes off by itself (the cover under it is what shows)
  if (from.dom) inTl.to(from.dom, { opacity: 0, duration: time.sceneOut, ease: ease.in }, 0);
  if (!from.root) v.alpha = 1;
  await inTl;
  if (from.root) from.root.visible = false;
  const outTl = gsap.timeline();
  if (to.root) {
    to.root.alpha = 1;
    settle(to.root, outTl, 0);
  }
  outTl.to(v, { alpha: 0, duration: time.sceneIn, ease: ease.out }, 0);
  if (to.dom) outTl.to(to.dom, { opacity: 1, duration: time.sceneIn, ease: ease.out }, 0);
  await outTl;
  v.visible = false;
}

async function swap(to: Scene, params?: unknown, show?: Show | null): Promise<void> {
  const from = active, broken: unknown[] = [];
  if (from?.root && from !== to) from.root.interactiveChildren = false;
  const heard = soundFor(to.id);
  try {
    await to.prepare?.(params);
  } catch (why) {
    // its pictures did not come: he stays where he is, and is heard there
    if (from?.root) from.root.interactiveChildren = true;
    soundFor(heard);
    throw why;
  }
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
  musicAt(to.softMusic ? "room" : "rest");
  active = to;
  setScene(to.id);
  shown?.(to.id);
  if (show) {
    // it stands behind the change unseen until this uncovers it: a second tap on the arrow fell through onto the home's profile
    if (to.root) {
      to.root.renderable = true;
      to.root.interactiveChildren = false;
    }
    // one that breaks off still ends in its scene: left as it was, it would stay unseen and deaf until a restart
    await show(from?.root ?? null, to.root).catch((why: unknown) => {
      broken.push(why);
      if (to.root) to.root.alpha = 1;
    });
    if (to.root) to.root.interactiveChildren = true;
  } else {
    if (from && from !== to) await through(from, to);
    else {
      // the first scene stands whole at once: the loading screen is still over it (main.ts bootDone), and a fade and a settle
      // under it were only 0.3 s more of loading. Its first drawing (the longest frame of the start) is over before the screen goes
      if (to.root) {
        to.root.renderable = true;
        to.root.alpha = 1;
      }
      if (to.dom) to.dom.style.opacity = "1";
      await nextFrame();
      await nextFrame();
    }
    if (to.root) {
      to.root.renderable = true;
      to.root.scale.set(shellLook.nav.sceneRestScale);
      to.root.position.set(0, 0);
      to.root.alpha = 1;
    }
  }
  if (from && from !== to) {
    from.leave();
    // (left in the middle of a show, neither its silence nor its sounds still to come go along)
    endShow();
    if (from.root) {
      from.root.visible = false;
      from.root.interactiveChildren = true;
    }
    if (from.dom) from.dom.hidden = true;
  }
  // a DOM screen over everything: the canvas has nothing visible to draw
  setRenderPaused(!!to.dom && !to.root);
  if (broken.length) throw broken[0];
}

/** Goes to a scene (pushes it). Asked for while a scene is changing, it goes once that change is done (the latest such
 *  way in only: a second tap on another door replaces the first). A way in that draws itself (`show`, the portal) is
 *  already playing when it asks: then it is refused, as its caller expects (it puts its door back). */
export async function go(id: string, params?: unknown, show?: Show): Promise<void> {
  const s = scenes.get(id);
  if (!s || (busy && show)) return;
  if (busy) {
    return new Promise<void>((done) => {
      const i = pending.findIndex((p) => p !== BACK);
      if (i >= 0) pending.splice(i, 1)[0].drop?.();
      pending.push({ run: () => void go(id, params, show).then(done), drop: done });
    });
  }
  if (s === active) return;
  busy = true;
  const prev = active;
  try {
    stack.push({ kind: "scene", id, close: () => void backTo(prev?.id ?? "home") });
    syncBrowser();
    syncBack();
    await swap(s, params, show);
  } catch (why) {
    // It never came in: there is no step back from it. The browser's own entry waits for the next change: what was lost may have
    // asked the page to start over (ui/dom/down.ts lostPiece), and a step in its history now would call that off
    if (active === prev) {
      forget(id);
      syncBack();
    }
    throw why;
  } finally {
    busy = false;
    takePending();
  }
}

/** Straight to a scene from any other one (the owner's list of screens): the history becomes the first scene and it. False:
 *  a scene is changing, or there is no first scene to come back to. */
export async function jump(id: string, params?: unknown): Promise<boolean> {
  const s = scenes.get(id), first = stack[0];
  if (!s || busy || !first) return false;
  busy = true;
  try {
    stack.length = 1;
    if (id !== first.id) stack.push({ kind: "scene", id, close: () => void backTo(first.id) });
    syncBrowser();
    syncBack();
    if (s !== active) await swap(s, params);
  } finally {
    busy = false;
    takePending();
  }
  return true;
}

/** Closes an open window by its id, also under others that stand over it. */
export function shut(id: string): boolean {
  const e = stack.find((x) => x.id === id && x.kind !== "scene");
  if (!e) return false;
  popOverlay(id);
  e.close();
  return true;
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

/** Back: closes the topmost sheet/modal, else leaves the scene. The root scene ignores it. A Back while a scene is
 *  changing (Telegram's button, the arrow, a quick second tap) is not lost: it is taken as soon as the change is done.
 *  `pressed`: by the arrow, which has sounded under the finger already. */
export function back(fromBrowser = false, pressed = false): void {
  if (stack.length <= 1) return;
  if (busy) return holdBack();
  if (top()!.kind === "scene" && active?.holdsBack?.()) return;
  const e = stack.pop()!;
  syncBack();
  if (!pressed) {
    haptic("press");
    sfx("tap", 0, 1, touch.tone.away);
  }
  e.close();
  // the browser's Back already took its entry; a step back taken here takes it away when nothing is left open
  if (!fromBrowser) syncBrowser();
}

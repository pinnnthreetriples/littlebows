// Hooks for the automatic checks (Playwright reads window.__probe): texts that left the screen or were squeezed to
// fit, scene switching without taps, a frozen clock for keyframe snapshots, memory numbers. Cheap and inert until
// called; nothing here runs per frame.
import { Rectangle, type Container } from "pixi.js";
import gsap from "gsap";
import { app } from "./app";
import { back, go, depth, navBusy } from "./nav";
import { freezeAt, paceWhy } from "./loop";
import { fillDetailed } from "./fill";
import { atlasStats } from "../ui/pixi/atlas";
import { Sticker } from "../ui/pixi/sticker";
import { Label, sharpness } from "../ui/pixi/kit";
import { StarLine } from "../ui/pixi/starLine";

// A check that records every animation (tests/e2e/same-look.spec.ts) defines this hook before the page loads.
(globalThis as { __gsapHook?: (g: typeof gsap) => void }).__gsapHook?.(gsap);

interface TextReport { text: string; x: number; y: number; w: number; h: number; squeeze: number; px: number; off: boolean;
  /** CSS px the letters stick out of the width they were given (0: they stand in it); the letters' own box; the part of the stage it is in */
  over: number; box: { x: number; y: number; w: number; h: number }; layer: number }

const scrolling = new WeakSet<Container>();
/** A container the player scrolls: what is in it may be below the screen (the checks only look at its sides). */
export const scrolls = (c: Container): void => void scrolling.add(c);

function texts(): TextReport[] {
  const out: TextReport[] = [];
  const W = app.screen.width, H = app.screen.height;
  // a page that scrolls (the home below the fold): its texts may lie below the screen, never past its sides
  let layer = 0;
  const walk = (c: Container, scrolled = false): void => {
    if (!c.visible || c.alpha < 0.05) return;
    scrolled ||= scrolling.has(c);
    // a line with drawn stars is one text: its words and its «★»
    if (c instanceof Sticker || c instanceof Label || c instanceof StarLine) {
      const b = c.getBounds();
      const text = c instanceof StarLine ? c.drawn : String((c as { text?: string }).text ?? "");
      if (text.trim() && b.width > 0) {
        const off = b.x < -2 || b.x + b.width > W + 2 || (!scrolled && (b.y < -2 || b.y + b.height > H + 2));
        // letters' size on the screen in CSS px: own size × the world scale
        const k = Math.hypot(c.worldTransform.a, c.worldTransform.b);
        const own = c instanceof Sticker ? c.style.size : c.fontPx;
        const own0 = c instanceof Sticker ? c.letters : c.getLocalBounds().rectangle;
        const m = c.worldTransform, p = m.apply({ x: own0.x, y: own0.y }), q = m.apply({ x: own0.right, y: own0.bottom });
        const box = new Rectangle(Math.min(p.x, q.x), Math.min(p.y, q.y), Math.abs(q.x - p.x), Math.abs(q.y - p.y));
        out.push({ text, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), squeeze: c instanceof Sticker ? +c.squeeze.toFixed(2) : 1, px: +(own * k).toFixed(1), off, over: c instanceof Sticker ? +(c.over * k).toFixed(1) : 0, box: { x: box.x, y: box.y, w: box.width, h: box.height }, layer });
      }
      return;
    }
    for (const k of c.children) walk(k as Container, scrolled);
  };
  app.stage.children.forEach((c, i) => {
    layer = i;
    walk(c as Container);
  });
  return out;
}

/** Words that stand still but whose letters are not on whole device pixels (tests/e2e/crisp.spec.ts): text, class, how far
 *  off. A word that moves (or is turned) is not checked: it glides on fractions of a pixel by design (keepSharp). */
function soft(): string[] {
  const out: string[] = [];
  const res = app.renderer.resolution;
  const off = (v: number) => Math.abs(v * res - Math.round(v * res));
  const walk = (c: Container): void => {
    if (!c.visible || c.alpha <= 0) return;
    if (c instanceof Sticker || c instanceof Label) {
      const text = String((c as { text?: string }).text ?? "");
      if (!text.trim()) return;
      const q = sharpness(c, c.face, c instanceof Sticker ? c.corner : c.letterCorner());
      if (!q?.still) return;
      let worst = q.off;
      // letters at the sticker's own scale: every one of them, not just the first
      const m = c.worldTransform;
      if (c instanceof Sticker && Math.abs(m.a - 1) < 0.001 && Math.abs(m.d - 1) < 0.001)
        for (const p of c.parts) {
          if (!p.visible || p.scale.x !== 1 || p.scale.y !== 1 || p.rotation !== 0 || p.pivot.x !== 0 || p.pivot.y !== 0) continue;
          const b = p.getBounds();
          worst = Math.max(worst, off(b.x), off(b.y));
        }
      if (worst > 0.02) out.push(`${text} (${c.constructor.name}, ${worst.toFixed(2)} device px off the grid)`);
      return;
    }
    for (const k of c.children) walk(k as Container);
  };
  walk(app.stage);
  return out;
}

/** Where every visible word's first letter is drawn (`drawn`: as the GPU puts it, so rounded to a device pixel if the letter asks
 *  for `roundPixels`) and where its carrier alone would put it (`ideal`: without the grid offset of `keepSharp`). `drawn - ideal`
 *  is the grid's share: it may slide, never step (tests/e2e/jitter.spec.ts). `moving`: the carrier is not standing. */
function words(): { text: string; ideal: { x: number; y: number }; drawn: { x: number; y: number }; moving: boolean }[] {
  const out: { text: string; ideal: { x: number; y: number }; drawn: { x: number; y: number }; moving: boolean }[] = [];
  const walk = (c: Container): void => {
    if (!c.visible || c.alpha <= 0.01) return;
    if (c instanceof Sticker || c instanceof Label) {
      const text = String((c as { text?: string }).text ?? "");
      const first = c instanceof Sticker ? c.parts.find((p) => p.visible) : c.face.children[c.face.children.length - 1];
      if (!text.trim() || !first) return;
      const o = c.toGlobal({ x: 0, y: 0 }), f = c.toGlobal({ x: c.face.x, y: c.face.y });
      const b = first.getBounds();
      const res = app.renderer.resolution;
      const snap = (v: number) => ((first as { roundPixels?: boolean }).roundPixels ? Math.round(v * res) / res : v);
      out.push({ text, ideal: { x: b.x - (f.x - o.x), y: b.y - (f.y - o.y) }, drawn: { x: snap(b.x), y: snap(b.y) }, moving: !sharpness(c, c.face, c instanceof Sticker ? c.corner : c.letterCorner())?.still });
      return;
    }
    for (const k of c.children) walk(k as Container);
  };
  walk(app.stage);
  return out;
}

/** What a part of the game reports to the checks (e.g. the deck: cards left, sold, kept), by name. */
const hooks = new Map<string, (...a: never[]) => unknown>();
export const probeHook = (name: string, fn: ((...a: never[]) => unknown) | null): void => void (fn ? hooks.set(name, fn) : hooks.delete(name));

/** The live tweens whose target is a destroyed Pixi object (or something hanging off one, as its scale or position), as
 *  «label: property» lines. A canary, not a full search: a tween on a plain object that drives Pixi from `onUpdate` is
 *  not seen. `_observer` is Pixi's own (private) link from a point to its container: if an update renames it, points stop
 *  being seen, and tests/bot/tweens.spec.ts's leak on purpose (a ring's own tweens) still has to be caught. */
function deadTweens(): string[] {
  const out: string[] = [];
  for (const t of gsap.globalTimeline.getChildren(true, true, false)) {
    for (const target of (t as gsap.core.Tween).targets() as { destroyed?: boolean; label?: string; _observer?: { destroyed?: boolean; label?: string } }[]) {
      const owner = target?.destroyed !== undefined ? target : target?._observer;
      if (owner?.destroyed) out.push(`${owner.label || "?"}: ${Object.keys((t as gsap.core.Tween).vars).filter((k) => !/^(on|duration|ease|delay|overwrite|repeat|yoyo)/.test(k)).join(",")}`);
    }
  }
  return out;
}

export function installProbe(): void {
  const heap = () => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
  (window as unknown as { __probe: unknown }).__probe = {
    texts,
    soft,
    words,
    go: (id: string) => go(id),
    back: () => back(),
    hook: (name: string, ...a: unknown[]) => (hooks.get(name) as ((...x: unknown[]) => unknown) | undefined)?.(...a),
    depth,
    busy: navBusy,
    freeze: (ms: number | null) => freezeAt(ms),
    // every texture on the GPU, largest first: { w, h, mib, label }
    textures: () => {
      const sys = (app.renderer as unknown as { texture?: { managedTextures?: { pixelWidth: number; pixelHeight: number; autoGenerateMipmaps?: boolean; label?: string; resource?: { src?: string; currentSrc?: string } }[] } }).texture;
      return (sys?.managedTextures ?? []).filter(Boolean).map((t) => ({ w: t.pixelWidth, h: t.pixelHeight, mib: +((t.pixelWidth * t.pixelHeight * 4 * (t.autoGenerateMipmaps ? 4 / 3 : 1)) / 1048576).toFixed(2), label: t.label ?? t.resource?.currentSrc ?? t.resource?.src ?? "" })).sort((a, b) => b.mib - a.mib);
    },
    stage: () => app.stage,
    // device pixels per CSS px the stage is drawn at
    res: () => app.renderer.resolution,
    mem: () => ({ heapMiB: +(heap() / 1048576).toFixed(1), atlas: atlasStats(), sprites: count(app.stage) }),
    // screens of pixels the GPU fills for one frame as the stage stands, and what fills them (tests/perf/gpu.spec.ts)
    fill: (top?: number) => fillDetailed(top),
    // why the scene is not at the idle pace (held, touched, its own check, the finite tweens that run)
    pace: () => paceWhy(),
    // GSAP tweens still alive on objects already destroyed (a leak: they run on, and a scene's leftovers pile up)
    deadTweens: () => deadTweens(),
  };
}

function count(c: Container): number {
  let n = 1;
  for (const k of c.children) n += count(k as Container);
  return n;
}

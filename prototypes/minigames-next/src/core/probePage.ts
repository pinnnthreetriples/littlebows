// Hooks for the automatic checks (Playwright reads window.__probe): texts that left the screen or were squeezed to
// fit, scene switching without taps, a frozen clock for keyframe snapshots, memory numbers. Cheap and inert until
// called; nothing here runs per frame. A piece of its own, fetched only for the checks (main.ts); what the game tells it is in probe.ts.
import { Rectangle, type Container, type EventBoundary } from "pixi.js";
import gsap from "gsap";
import { app } from "./app";
import { back, go, depth, navBusy } from "./nav";
import { freezeAt, paceWhy } from "./loop";
import { fillDetailed } from "./fill";
import { hooks, scrolling } from "./probe";
import { atlasStats } from "../ui/pixi/atlas";
import { Sticker } from "../ui/pixi/sticker";
import { Label, sharpness } from "../ui/pixi/kit";
import { StarLine } from "../ui/pixi/starLine";
import { uiLook } from "../design/parts/ui";

interface Box { x: number; y: number; w: number; h: number }
const boxOf = (r: { x: number; y: number; width: number; height: number }): Box => ({ x: r.x, y: r.y, w: r.width, h: r.height });
interface TextReport { text: string; x: number; y: number; w: number; h: number; squeeze: number; px: number; off: boolean;
  /** CSS px the letters stick out of the width they were given (0: they stand in it); the letters' own box; the part of the stage it is in */
  over: number; box: Box; layer: number;
  /** its turn in the drawing (`drawOrder`): what has a later one is drawn over it; a part of a page that scrolls */
  order: number; scrolled: boolean;
  /** what is seen of it, turned and bent words too (`box` is right only for a straight one) */
  seen: Box }

/** The turn of everything on the stage in the drawing: a part before what is in it, then the parts after it. */
function drawOrder(): Map<Container, number> {
  const out = new Map<Container, number>();
  const walk = (c: Container): void => {
    out.set(c, out.size);
    for (const k of c.children) walk(k as Container);
  };
  walk(app.stage);
  return out;
}

function texts(): TextReport[] {
  const out: TextReport[] = [], order = drawOrder();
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
        // letters' size on the screen in CSS px: own size × the world scale
        const k = Math.hypot(c.worldTransform.a, c.worldTransform.b);
        const own = c instanceof Sticker ? c.style.size : c.fontPx;
        const own0 = c instanceof Sticker ? c.letters : c.getLocalBounds().rectangle;
        const m = c.worldTransform, p = m.apply({ x: own0.x, y: own0.y }), q = m.apply({ x: own0.right, y: own0.bottom });
        const box = new Rectangle(Math.min(p.x, q.x), Math.min(p.y, q.y), Math.abs(q.x - p.x), Math.abs(q.y - p.y));
        // what is seen of it: a sticker's picture without the clear edge it keeps around the outline and the shadow
        const see = c instanceof Sticker ? b.rectangle.clone().pad(-uiLook.sticker.padExtra * k) : b;
        const off = see.x < -2 || see.x + see.width > W + 2 || (!scrolled && (see.y < -2 || see.y + see.height > H + 2));
        out.push({ text, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), squeeze: c instanceof Sticker ? +c.squeeze.toFixed(2) : 1, px: +(own * k).toFixed(1), off, over: c instanceof Sticker ? +(c.over * k).toFixed(1) : 0, box: boxOf(box), layer, order: order.get(c)!, scrolled, seen: boxOf(see) });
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

/** A part that answers a finger, in CSS px of the screen: `x`…`h` the zone that answers, `drawn` what is seen of it. */
interface TapReport extends Box { label: string; layer: number; drawn: Box;
  /** its turn in the drawing (`drawOrder`) and the last turn of what is in it; the turn of the tappable part it stands in (-1: none) */
  order: number; last: number; within: number;
  /** a part of a page that scrolls */
  scrolled: boolean;
  /** the turn of what a tap on the middle of the zone reaches: its own (or of what is in it), another part's, -1 nothing; null: off the screen */
  middle: number | null }

/** how far past the screen's edges a zone is looked for, and the steps of the look, CSS px */
const LOOK = { pad: 64, wide: 8, fine: 4, halvings: 5 };

/** The box round the points of `area` that `answers` says yes to: a grid of looks, then each edge halved down to a part of a pixel. */
function zoneOf(area: Rectangle, step: number, answers: (x: number, y: number) => boolean): Box | null {
  type P = { x: number; y: number };
  // the points that say yes farthest to the left, the right, the top and the bottom
  const far: P[] = [];
  for (let y = area.top + step / 2; y < area.bottom; y += step)
    for (let x = area.left + step / 2; x < area.right; x += step) {
      if (!answers(x, y)) continue;
      const p = { x, y };
      if (!far.length) far.push(p, p, p, p);
      if (x < far[0].x) far[0] = p;
      if (x > far[1].x) far[1] = p;
      far[3] = p;
    }
  if (!far.length) return null;
  const edge = (p: P, dx: number, dy: number): number => {
    let yes = 0, no = step;
    for (let i = 0; i < LOOK.halvings; i++) {
      const m = (yes + no) / 2;
      if (answers(p.x + dx * m, p.y + dy * m)) yes = m;
      else no = m;
    }
    return dx ? p.x + dx * yes : p.y + dy * yes;
  };
  const x = edge(far[0], -1, 0), y = edge(far[2], 0, -1);
  return { x, y, w: edge(far[1], 1, 0) - x, h: edge(far[3], 0, 1) - y };
}

/** The visible parts that answer a finger, in the order they are drawn, each with the zone Pixi itself answers in: a `hitArea`
 *  where the part has one (many are functions, so it is looked for point by point), else what is drawn of it. */
function taps(): TapReport[] {
  const out: TapReport[] = [], order = drawOrder();
  // the renderer's own class: imported here it would split Pixi's chunk in the players' build
  const Boundary = app.renderer.events.rootBoundary.constructor as typeof EventBoundary;
  const screen = new Rectangle(0, 0, app.screen.width, app.screen.height), stage = new Boundary(app.stage);
  const bounds = (c: Container): Rectangle => c.getBounds().rectangle.clone();
  const own = (c: Container): Box | null => {
    const area = c.hitArea;
    if (!area) {
      const b = new Boundary(c);
      return zoneOf(bounds(c), LOOK.fine, (x, y) => !!b.hitTest(x, y));
    }
    const m = c.worldTransform;
    if (area instanceof Rectangle) {
      const ps = [[area.left, area.top], [area.right, area.top], [area.left, area.bottom], [area.right, area.bottom]].map(([x, y]) => m.apply({ x, y }));
      const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y), x = Math.min(...xs), y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }
    return zoneOf(screen.clone().pad(LOOK.pad), LOOK.wide, (x, y) => {
      const p = m.applyInverse({ x, y });
      return area.contains(p.x, p.y);
    });
  };
  /** the part's name, or the nearest named part's round it, with the words on it */
  const nameOf = (c: Container): string => {
    const word = (k: Container): string => (k instanceof Sticker || k instanceof Label ? k.text : k instanceof StarLine ? k.drawn : k.children.reduce((w, x) => w || word(x as Container), "")).trim();
    let n: Container | null = c;
    while (n && !n.label) n = n.parent;
    const says = word(c);
    return `${n?.label ?? "?"}${says ? ` «${says}»` : ""}`;
  };
  const walk = (c: Container, layer: number, within: number, scrolled: boolean, over: number): void => {
    const alpha = over * c.alpha;
    if (!c.visible || !c.renderable || alpha < 0.05 || c.eventMode === "none") return;
    scrolled ||= scrolling.has(c);
    if (c.isInteractive()) {
      const z = own(c), at = order.get(c)!;
      if (z && z.x < screen.right && z.y < screen.bottom && z.x + z.w > 0 && z.y + z.h > 0) {
        const x = z.x + z.w / 2, y = z.y + z.h / 2;
        const hit = screen.contains(x, y) ? (stage.hitTest(x, y) as Container | null) : undefined;
        let last: Container = c;
        while (last.children.length) last = last.children[last.children.length - 1] as Container;
        out.push({ label: nameOf(c), layer, ...z, drawn: boxOf(bounds(c)), order: at, last: order.get(last)!, within, scrolled, middle: hit === undefined ? null : hit ? order.get(hit)! : -1 });
        within = at;
      }
    }
    if (c.interactiveChildren) for (const k of c.children) walk(k as Container, layer, within, scrolled, alpha);
  };
  app.stage.children.forEach((c, i) => walk(c as Container, i, -1, false, 1));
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
    taps,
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

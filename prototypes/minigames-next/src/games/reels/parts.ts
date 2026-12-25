// What «Барабаны» is put together from: its pictures as sprites that stand at their size in stage units, pieces drawn once by code into the
// shared atlas (a strip, a ring, a soft light), and the sparks. All of it lies on two or three pages, so the whole scene is a few draw calls.
import { Rectangle, Sprite, Texture } from "pixi.js";
import { tex } from "../../core/assets";
import type { ArtName } from "../../design/art";
import { peekLook } from "../../design/parts/peek";
import { reelsLook, type Burst } from "../../design/parts/reels";
import { Flicker } from "../../fx/flicker";
import type { Emitter } from "../../fx/particles";
import { scaled } from "../../fx/particles";
import { atlasPiece } from "../../ui/pixi/atlas";
import { FILM_CROP, type Piece } from "../../ui/pixi/peekFilm";

const R = reelsLook, BAKE = R.stage.bake;
type Stops = readonly (readonly [number, string])[];
type Paint = (c: CanvasRenderingContext2D) => void;

/** the scene's pictures, each as big as it stands (units): they go with the bundle */
const parts = new Map<ArtName, Texture>();
/** what was drawn by code: it stays in the atlas between two visits */
const baked = new Map<string, Texture>();

export function part(name: ArtName): Texture {
  let t = parts.get(name);
  if (t) return t;
  const from = tex(name), s = R.size[name];
  if (!s) throw new Error(`no size of ${name} (design/parts/reels.ts)`);
  t = new Texture({ source: from.source, frame: from.frame, orig: new Rectangle(0, 0, s[0], s[1]) });
  parts.set(name, t);
  return t;
}
/** What a film window shows of a video that has no piece of its own: the reels' blurred pictures (rl_frag*), one after another. */
let stock: Piece | null = null;
export function stockPiece(): Piece {
  if (stock) return stock;
  const V = peekLook.stock, each = Math.round(V.s * peekLook.sheet.fps), frames: Texture[] = [];
  for (let i = 0; i < V.n; i++) {
    const { source, frame: f } = part(`rl_frag${i}` as ArtName), w = f.height * FILM_CROP, t = new Texture({ source, frame: new Rectangle(f.x + (f.width - w) / 2, f.y, w, f.height) });
    for (let k = 0; k < each; k++) frames.push(t);
  }
  return (stock = { frames, jumps: Uint8Array.from(frames, (_, i) => (i % each ? 0 : 1)), duration: frames.length / peekLook.sheet.fps });
}
/** The pictures are leaving the memory. */
export function dropParts(): void {
  for (const t of [...parts.values(), ...new Set(stock?.frames)]) t.destroy(false);
  parts.clear();
  stock = null;
}

function put(s: Sprite, x: number, y: number, k: number): Sprite {
  s.anchor.set(0.5);
  s.position.set(x, y);
  s.scale.set(k);
  return s;
}
export const middle = (t: Texture, x = 0, y = 0, k = 1): Sprite => put(new Sprite(t), x, y, k);
/** the same for what comes and goes all the time (fx/flicker.ts) */
export const blink = (t: Texture | ArtName, x = 0, y = 0, k = 1): Sprite => put(new Flicker(typeof t === "string" ? part(t) : t), x, y, k);
export const spr = (name: ArtName, x = 0, y = 0, k = 1): Sprite => middle(part(name), x, y, k);

/** A piece w×h units drawn once; `inset` units are left off its edges in the picture (a strip that is stretched must not take in its clear edge). */
export function bake(key: string, w: number, h: number, paint: Paint, inset = 0): Texture {
  let t = baked.get(key);
  if (t) return t;
  const p = atlasPiece(w / BAKE, h / BAKE, (c) => {
    c.scale(1 / BAKE, 1 / BAKE);
    paint(c);
  });
  const f = p.frame, e = inset / BAKE;
  t = new Texture({ source: p.source, frame: new Rectangle(f.x + e, f.y + e, f.width - 2 * e, f.height - 2 * e), orig: new Rectangle(0, 0, w, h) });
  baked.set(key, t);
  return t;
}
export function down(c: CanvasRenderingContext2D, y0: number, y1: number, stops: Stops): CanvasGradient {
  const g = c.createLinearGradient(0, y0, 0, y1);
  for (const [o, color] of stops) g.addColorStop(o, color);
  return g;
}
export function round(c: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string | CanvasGradient): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
}

/** the ring that spreads from a tap, and from where a video vanished */
export function tapRing(): Texture {
  const W = R.wind.ring, s = 2 * (W.r + W.line / 2 + W.pad);
  return bake("rl:tapRing", s, s, (c) => {
    c.beginPath();
    c.arc(s / 2, s / 2, W.r, 0, Math.PI * 2);
    c.lineWidth = W.line;
    c.strokeStyle = W.color;
    c.stroke();
  });
}

/** a soft white light, to be tinted */
export function whiteLight(): Texture {
  const L = R.film.light, r = L.r;
  return bake("rl:whiteLight", 2 * r, 2 * r, (c) => {
    const g = c.createRadialGradient(r, r, 0, r, r, r);
    for (const [o, color] of L.stops) g.addColorStop(o, color);
    round(c, r, r, r, g);
  });
}

const between = (a: number, b: number): number => a + Math.random() * (b - a);
/** A handful of sparks from a point, more of them upwards; `w`: spread along a line so wide. */
export function burst(e: Emitter, x: number, y: number, B: Burst, w = 0): void {
  const S = R.spark;
  for (let i = 0, n = B.n > 1 ? scaled(B.n) : B.n; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = B.v * Math.random(), r = (B.r ?? 0) * (Math.random() - 0.5) * 2;
    e.add({
      art: S.art, x: x + r + w * (Math.random() - 0.5), y, vx: Math.cos(a) * v, vy: (Math.sin(a) - S.lift) * v, g: S.g, drag: S.drag, vr: 0, fade: S.fade,
      size: S.unit * B.size * between(S.sizeMin, S.sizeMax), life: between(S.lifeMin, S.lifeMax),
    });
  }
}

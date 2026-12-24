// The blurred preview of a won video («предпоказ», design/parts/peek.ts): a few moments of the very video the player won,
// blurred by the bot, played in a small film window drawn in layers. The bot cuts them out of the video itself
// (services/peek_queue.py) and the server sends their addresses with the cards and the chests (`peek`, `peeks`) while the
// owner's switch «Предпоказ видео» is on. A video without its piece shows what it always showed (the clapper, the closed
// chest). The demo's `&peek` shows drawn stand-ins instead (lab/peekDemo.ts, never in the bot's build).
import { Assets, Container, Rectangle, Sprite, Texture } from "pixi.js";
import { peekLook } from "../../design/parts/peek";
import { ease, palette, rgba } from "../../design/tokens";
import { D2R, TAU, outCubic } from "../../fx/curves";
import { glow, vignette } from "../../fx/textures";
import { dev, DEMO } from "../../services/api";
import { atlasPiece } from "../../ui/pixi/atlas";
import { plate } from "../../ui/pixi/frames";
import { pic } from "../../ui/pixi/kit";

const S = peekLook.sheet, F = peekLook.film;

/** The demo shows its stand-in pieces (`&peek`); never outside the demo. */
export const demoPeek = (): boolean => import.meta.env.MODE !== "bot" && DEMO && dev("peek") !== null;

/** A video's piece: its frames cut from the sheet (one texture), cut-boundary jump flags, and duration in seconds. */
export interface Piece { frames: Texture[]; jumps: Uint8Array; duration: number }
const pieces = new Map<string, Promise<Piece | null>>();

/** the cell is square, the picture between the strips narrower: each frame is its middle part */
const CROP = 1 - (2 * F.stripK) / (1 - 2 * F.rimK);
function parseQuery(url: string): { frames: number | null; cuts: number[] | null } {
  const q = url.indexOf("?");
  if (q < 0) return { frames: null, cuts: null };
  const params = new URLSearchParams(url.slice(q + 1));
  const rawF = Number(params.get("f"));
  const frames = Number.isInteger(rawF) && rawF > 0 ? rawF : null;
  const rawM = params.get("m");
  const cuts = rawM ? rawM.split(",").map(Number).filter((x) => Number.isInteger(x) && x >= 0) : null;
  return { frames, cuts: cuts?.length ? cuts : null };
}
function cut(sheet: Texture, url: string): Piece {
  const cols = Math.max(1, Math.round(sheet.width / S.cell));
  const rows = Math.max(1, Math.round(sheet.height / S.cell));
  const { frames: asked, cuts } = parseQuery(url);
  const total = Math.max(1, Math.min(cols * rows, asked ?? cols * rows));
  const frames: Texture[] = [], cw = S.cell * CROP;
  for (let i = 0; i < total; i++) {
    const x = (i % cols) * S.cell + (S.cell - cw) / 2, y = Math.floor(i / cols) * S.cell;
    frames.push(new Texture({ source: sheet.source, frame: new Rectangle(x, y, cw, S.cell) }));
  }
  const jumps = new Uint8Array(total);
  if (cuts) {
    for (const c of cuts) if (c < total) jumps[c] = 1;
  } else if (asked === null) {
    const step = Math.max(1, Math.round(S.frames / S.moments));
    for (let i = 0; i < total; i += step) jumps[i] = 1;
  } else {
    jumps[0] = 1;
  }
  return { frames, jumps, duration: total / S.fps };
}

/** The piece of a sheet at `url` (loaded once; a failed load is no piece). The sheets load side by side: at most the three
 *  chests' (~50 KB each) — a deck of two and more videos asks for none — and one after another they came too late for a
 *  quick tap (owner 2026-12-20). */
export function loadPiece(url: string | null | undefined): Promise<Piece | null> {
  if (!url) return Promise.resolve(null);
  let p = pieces.get(url);
  if (!p) {
    p = Assets.load<Texture>(url).then((tex) => cut(tex, url), () => null);
    pieces.set(url, p);
  }
  return p;
}

/** The pieces of these addresses, in order (the server's `peek` / `peeks`; "" or null: none), in the demo its stand-ins */
export async function piecesOf(urls: readonly (string | null | undefined)[], each?: (i: number, p: Piece | null) => void): Promise<(Piece | null)[]> {
  // the mode is spelt out here so that the bot's build drops the stand-ins' module altogether
  const shown = import.meta.env.MODE !== "bot" && demoPeek() ? (await import("../../lab/peekDemo")).demoPeeks(urls.length) : urls;
  return Promise.all(shown.map((u, i) => loadPiece(u).then((p) => (each?.(i, p), p))));
}

/** The screen that showed them is gone: their sheets leave the memory (a deck of ten is ten sheets) */
export function dropPieces(): void {
  for (const url of pieces.keys()) void Assets.unload(url).catch(() => undefined);
  pieces.clear();
}

// ---- the film's perforation: a strip of dark film with its holes, painted into the atlas once per size in `phases`
// steps of a hole (the film runs by showing the next one; a texture swap, no tiling: it draws in the one batch) ----
const strips = new Map<string, Texture[]>();
function stripTex(w: number, h: number, pitch: number): Texture[] {
  const key = `${Math.round(w)}:${Math.round(h)}:${Math.round(pitch)}`;
  let t = strips.get(key);
  if (t) return t;
  t = Array.from({ length: F.phases }, (_, k) => atlasPiece(w, h, (c) => {
    c.fillStyle = rgba(F.strip, 1);
    c.fillRect(0, 0, w, h);
    const hw = w * F.holeW, hh = pitch * F.holeH, off = (k / F.phases) * pitch;
    c.fillStyle = rgba(F.hole, F.holeAlpha);
    for (let y = off - pitch; y < h; y += pitch) {
      c.beginPath();
      c.roundRect((w - hw) / 2, y + (pitch - hh) / 2, hw, hh, hw * F.holeR);
      c.fill();
    }
  }));
  strips.set(key, t);
  return t;
}

/** the window's gold rim (a gradient over it, a fine dark line inside), painted once per size (kept: a new piece of the
 *  shared atlas for every window opened filled its pages, which are never given back) */
const rims = new Map<string, Texture>();
function rimTex(s: number, rim: number): Texture {
  const key = `${s.toFixed(2)}:${rim.toFixed(2)}`;
  const had = rims.get(key);
  if (had) return had;
  const t = atlasPiece(s, s, (c) => {
    const r = s * F.rK, e = rim / 2, g = c.createLinearGradient(0, 0, s, s);
    for (const [at, col] of F.rim) g.addColorStop(at, rgba(col, 1));
    c.beginPath();
    c.roundRect(e, e, s - rim, s - rim, Math.max(0, r - e));
    c.lineWidth = rim;
    c.strokeStyle = g;
    c.stroke();
    const w = rim * F.inner, ei = rim + w / 2;
    c.beginPath();
    c.roundRect(ei, ei, s - 2 * ei, s - 2 * ei, Math.max(0, r - ei));
    c.lineWidth = w;
    c.strokeStyle = rgba(F.rimIn, 1);
    c.stroke();
  });
  rims.set(key, t);
  return t;
}

/** The film window: `size` px square around its origin. Alive by `update(t)` (seconds, the page's clock). Its piece plays
 *  all its moments, round and round, jumping from one to the next. */
export class PeekFilm extends Container {
  readonly halo = new Sprite(glow());
  private pic = new Sprite();
  private left: Sprite;
  private right: Sprite;
  private holes: Texture[];
  private flick = new Sprite(glow());
  private play: Sprite;
  private glint: Sprite;
  private inner = new Container({ label: "film" });
  private t0 = -1;
  private last = -1;
  private jumpAt = -1;
  private clipW: number;
  private pitch: number;
  private playK: number;
  private glintK: number;
  private hk: number;
  private inH: number;

  constructor(readonly size: number, private shown: Piece | null) {
    super({ label: "peek" });
    const s = size, rim = Math.max(F.rimMin, s * F.rimK), sw = s * F.stripK, inner = s - 2 * rim;
    this.pitch = s * F.pitchK;
    this.inH = inner;
    this.halo.anchor.set(0.5);
    this.halo.blendMode = "add";
    this.halo.tint = palette[F.halo.tint];
    this.hk = (s * F.halo.k) / this.halo.texture.width;
    this.halo.scale.set(this.hk);
    this.halo.alpha = F.halo.alpha;
    const back = plate(s, s, { fill: F.fill, alpha: F.fillAlpha, r: s * F.rK });
    back.position.set(-s / 2, -s / 2);
    this.clipW = inner - 2 * sw;
    this.pic.anchor.set(0.5);
    this.pic.width = this.clipW;
    this.pic.height = inner;
    this.holes = stripTex(sw, inner, this.pitch);
    const strip = (x: number) => {
      const st = new Sprite(this.holes[0]);
      st.position.set(x, -inner / 2);
      return st;
    };
    this.left = strip(-inner / 2);
    this.right = strip(inner / 2 - sw);
    const vig = new Sprite(vignette());
    vig.anchor.set(0.5);
    vig.width = this.clipW;
    vig.height = inner;
    vig.alpha = F.vignette;
    this.flick.anchor.set(0.5);
    this.flick.tint = palette[F.flicker.tint];
    this.flick.width = this.clipW;
    this.flick.height = inner;
    this.flick.alpha = 0;
    this.play = pic("pc_play", s * F.play.k);
    this.play.position.set(s * F.play.at.x, s * F.play.at.y);
    this.playK = this.play.scale.x;
    this.glint = pic("fx_glint", s * F.glint.k);
    this.glint.position.set(s * F.glint.at.x, s * F.glint.at.y);
    this.glintK = this.glint.scale.x;
    this.inner.addChild(this.pic, vig, this.flick, this.left, this.right);
    // the rim on top of the film's edge: the plate draws both, the film sits inside its rim
    const rimOnly = new Sprite(rimTex(s, rim));
    rimOnly.position.set(-s / 2, -s / 2);
    this.addChild(this.halo, back, this.inner, rimOnly, this.play, this.glint);
    this.frame(0);
  }

  /** the piece it plays (a card's comes after the card was drawn) */
  set piece(p: Piece | null) {
    this.shown = p;
  }

  /** the piece's loop duration in seconds */
  get duration(): number {
    return this.shown?.duration ?? S.frames / S.fps;
  }

  /** play again from the first frame (at the next update) */
  start(): void {
    this.t0 = -1;
    this.last = -1;
  }

  private frame(n: number): void {
    const p = this.shown;
    if (!p) return;
    this.pic.texture = p.frames[n % p.frames.length];
    this.pic.width = this.clipW;
    this.pic.height = this.inH;
  }

  update(t: number): void {
    const H = F.halo, wave = (p: number) => 0.5 - 0.5 * Math.cos((t / p) * TAU);
    this.halo.scale.set(this.hk * (H.lo + (H.hi - H.lo) * wave(H.period)));
    this.play.scale.set(this.playK * (F.play.lo + (F.play.hi - F.play.lo) * wave(F.play.period)));
    const g = (t % F.glint.period) / F.glint.period, gu = g < F.glint.on ? Math.sin((g / F.glint.on) * Math.PI) : 0;
    this.glint.alpha = gu;
    this.glint.scale.set(this.glintK * gu);
    this.glint.rotation = g * TAU;
    if (this.t0 < 0) this.t0 = t;
    const run = (t - this.t0) * S.fps, n = Math.floor(run);
    if (n !== this.last) {
      const p = this.shown;
      if (p && p.jumps[n % p.frames.length]) this.jumpAt = t;
      this.last = n;
      this.frame(n);
      this.flick.alpha = F.flicker.lo + Math.random() * (F.flicker.hi - F.flicker.lo);
    }
    // the strips run: the holes step on with every phase of a frame, the film jumps between the moments
    const ph = (n * F.phases + Math.min(F.phases - 1, Math.floor(((t - this.t0) * S.fps - n) * F.phases / F.stepK))) % F.phases;
    this.left.texture = this.right.texture = this.holes[ph];
    const j = this.jumpAt < 0 ? 1 : (t - this.jumpAt) / F.jumpT;
    this.inner.y = j < 1 ? -this.size * F.jumpK * (1 - outCubic(j)) : 0;
    if (j < 1) this.flick.alpha = Math.max(this.flick.alpha, F.flash * (1 - j));
  }
}

/** a window pops in at its place (scale from `in.from`, a small turn) */
export function popIn(tl: gsap.core.Timeline, film: PeekFilm, at: number, k = 1): void {
  tl.fromTo(film.scale, { x: k * F.in.from, y: k * F.in.from }, { x: k, y: k, duration: F.in.t, ease: ease.pop }, at);
  tl.fromTo(film, { alpha: 0, rotation: F.in.rot * D2R }, { alpha: 1, rotation: 0, duration: F.in.t, ease: ease.pop }, at);
}

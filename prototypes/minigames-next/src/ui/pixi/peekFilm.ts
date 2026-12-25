// The film window of a blurred preview (look: design/parts/peek.ts `film`), the ONE look of a preview in the whole game: the deck's card, the chests of the
// wheel and «Сапёр», the chests of «Барабаны» and its window «ВИДЕО!» (which turns in space and takes only the painted parts, `filmParts`). What is shown in it
// comes from games/chest/peek.ts.
import { Container, Sprite, type Texture } from "pixi.js";
import { peekLook } from "../../design/parts/peek";
import { ease, palette, rgba } from "../../design/tokens";
import { D2R, TAU, outCubic } from "../../fx/curves";
import { glow, vignette } from "../../fx/textures";
import { atlasPiece } from "./atlas";
import { plate } from "./frames";
import { pic } from "./kit";

const S = peekLook.sheet, F = peekLook.film;

/** A video's piece: its frames cut from the sheet (one texture), cut-boundary jump flags, and duration in seconds. */
export interface Piece { frames: Texture[]; jumps: Uint8Array; duration: number }
/** how wide the picture between the strips is, a share of its height */
export const FILM_CROP = 1 - (2 * F.stripK) / (1 - 2 * F.rimK);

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

/** The painted parts of a window `s` px square: its rim, the strip in `phases` steps of a hole; how thick the rim is, how big the strip */
export function filmParts(s: number): { rim: Texture; strips: Texture[]; edge: number; w: number; h: number } {
  const edge = Math.max(F.rimMin, s * F.rimK), w = s * F.stripK, h = s - 2 * edge;
  return { rim: rimTex(s, edge), strips: stripTex(w, h, s * F.pitchK), edge, w, h };
}
/** which of the strip's steps is seen `run` frames into the piece: it steps on early in a frame, then stands */
export const filmPhase = (run: number): number => {
  const n = Math.floor(run);
  return (n * F.phases + Math.min(F.phases - 1, Math.floor(((run - n) * F.phases) / F.stepK))) % F.phases;
};

/** a slow breath: 0..1..0 every `period` s */
const wave = (t: number, period: number): number => 0.5 - 0.5 * Math.cos((t / period) * TAU);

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
  private playK: number;
  private glintK: number;
  private hk: number;
  private inH: number;

  constructor(readonly size: number, private shown: Piece | null) {
    super({ label: "peek" });
    const s = size, { rim, strips: holes, w: sw, h: inner } = filmParts(s);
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
    this.holes = holes;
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
    const rimOnly = new Sprite(rim);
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
    const H = F.halo;
    this.halo.scale.set(this.hk * (H.lo + (H.hi - H.lo) * wave(t, H.period)));
    this.play.scale.set(this.playK * (F.play.lo + (F.play.hi - F.play.lo) * wave(t, F.play.period)));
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
    this.left.texture = this.right.texture = this.holes[filmPhase(run)];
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

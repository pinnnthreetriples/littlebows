// Stretchable frames cut from the art (the old CSS border-image recipes): capsule (button2), panel, jelly fills; and the
// plain plate painted by code (plate). A frame grows in width and height; its corners keep the size the design gives
// (border = h/2 for a capsule).
import { Container, Mesh, MeshGeometry, NineSliceSprite, Sprite, Texture } from "pixi.js";
import { art, type ArtName } from "../../design/art";
import { tex } from "../../core/assets";
import { band } from "../../fx/textures";
import { uiLook } from "../../design/parts/ui";
import { rgba, type ColorName } from "../../design/tokens";
import { atlasPiece } from "./atlas";
import { smooth } from "./smooth";
import { canvasSource } from "./canvasSource";

/** A 9-slice of an art piece. `border` = the on-screen width of the slice edge in CSS px. */
export class Frame extends Container {
  readonly nine: NineSliceSprite;
  private k = 1;
  private bw: number;
  /** `skin`: another texture cut as `name` is (the violet glass is the green one repainted) */
  constructor(name: ArtName, w: number, h: number, border: number, skin?: Texture) {
    super({ label: name });
    const def = art[name] as { slice?: number[]; srcW?: number };
    const t = skin ?? tex(name);
    const ratio = t.width / (def.srcW ?? t.width);
    const sl = (def.slice ?? [0, 0, 0, 0]).map((v) => v * ratio);
    this.bw = border;
    const k = sl[0] > 0 ? border / sl[0] : 1;
    if (k < 1) {
      // the picture is shown smaller than it is drawn: it is shrunk once, smoothly, to the size its corners have on
      // screen (ui/pixi/smooth.ts), and the frame is cut from that; shrunk by the GPU, its gold edge came out in steps
      const small = smooth(t, t.width * k, t.height * k, { end: 0 });
      const kx = small.width / t.width, ky = small.height / t.height;
      this.nine = new NineSliceSprite({ texture: small, leftWidth: sl[0] * kx, topHeight: sl[1] * ky, rightWidth: sl[2] * kx, bottomHeight: sl[3] * ky });
    } else {
      this.k = k;
      this.nine = new NineSliceSprite({ texture: t, leftWidth: sl[0], topHeight: sl[1], rightWidth: sl[2], bottomHeight: sl[3] });
    }
    this.addChild(this.nine);
    this.resize(w, h);
  }
  resize(w: number, h: number): void {
    this.nine.scale.set(this.k);
    this.nine.width = Math.max(w / this.k, this.nine.leftWidth + this.nine.rightWidth + 1);
    this.nine.height = Math.max(h / this.k, this.nine.topHeight + this.nine.bottomHeight + 1);
  }
  get border(): number {
    return this.bw;
  }
}

/** The gold-framed violet glass pill (old `.cap`). */
export const capsule = (w: number, h: number): Frame => new Frame("button2", w, h, h / 2);
/** The gold-framed panel (old `.pnl`), border width defaults to 20. */
export const panel = (w: number, h: number, border: number = uiLook.frames.panelBorder): Frame => new Frame("panel", w, h, border);
/** Jelly fill: green (bt_glass), gold or pink. */
export const jelly = (w: number, h: number, tone: "green" | "gold" | "pink" = "green"): Frame =>
  new Frame(tone === "green" ? "bt_glass" : tone === "gold" ? "gl_gold" : "gl_pink", w, h, h / 2);

/** A plain plate: a rounded box in one colour of the palette (`r`: its corners, h/2 = a capsule) and, if `rim` is given, a
 *  thin line of `rimW` just inside its edge. */
export interface PlateLook { fill: ColorName; alpha: number; r?: number; rim?: ColorName; rimAlpha?: number; rimW?: number }
const plates = new Map<string, Texture>();
/** A plain plate (the dark plate under a price, the pocket on a button, a history row, a sheet's error box). Painted once
 *  into the atlas by the canvas, whose edges are smooth: a Graphics shape comes out in steps (the game runs with
 *  antialias off). One texture per size and look. Origin: its top-left. */
export function plate(w: number, h: number, o: PlateLook): Sprite {
  const r = o.r ?? h / 2, key = [w, h, r, o.fill, o.alpha, o.rim, o.rimAlpha, o.rimW].join(":");
  let t = plates.get(key);
  if (!t) {
    t = atlasPiece(w, h, (c) => {
      c.beginPath();
      c.roundRect(0, 0, w, h, r);
      c.fillStyle = rgba(o.fill, o.alpha);
      c.fill();
      if (!o.rim || !o.rimW) return;
      const e = o.rimW / 2;
      c.beginPath();
      c.roundRect(e, e, w - o.rimW, h - o.rimW, Math.max(0, r - e));
      c.lineWidth = o.rimW;
      c.strokeStyle = rgba(o.rim, o.rimAlpha ?? 1);
      c.stroke();
    });
    plates.set(key, t);
  }
  return new Sprite(t);
}

/** Rounded-capsule triangle-fan mesh (no stencil mask: Metal on iPhone corrupts adjacent UI under stencil masks). */
const PILL_ARC = 8; // not-look: segments per semicircle end
const PILL_VERTS = 1 + (PILL_ARC + 1) * 2; // not-look: centre + left/right semicircle perimeter vertices
const PILL_INDICES = (() => {
  const ring = (PILL_ARC + 1) * 2;
  const idx = new Uint32Array(ring * 3);
  for (let i = 0; i < ring; i++) {
    idx[i * 3] = 0;
    idx[i * 3 + 1] = i + 1;
    idx[i * 3 + 2] = ((i + 1) % ring) + 1;
  }
  return idx;
})();

function makePillGeometry(): MeshGeometry {
  return new MeshGeometry({
    positions: new Float32Array(PILL_VERTS * 2),
    uvs: new Float32Array(PILL_VERTS * 2),
    indices: PILL_INDICES,
  });
}

function writePill(pos: Float32Array, w: number, h: number): void {
  const r = Math.min(w, h) / 2, cxL = r, cxR = w - r, cy = h / 2;
  pos[0] = w / 2;
  pos[1] = cy;
  let k = 2;
  // right semicircle: -PI/2 -> +PI/2 (top-right to bottom-right)
  for (let i = 0; i <= PILL_ARC; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / PILL_ARC;
    pos[k++] = cxR + Math.cos(a) * r;
    pos[k++] = cy + Math.sin(a) * r;
  }
  // left semicircle: +PI/2 -> +3*PI/2 (bottom-left to top-left)
  for (let i = 0; i <= PILL_ARC; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / PILL_ARC;
    pos[k++] = cxL + Math.cos(a) * r;
    pos[k++] = cy + Math.sin(a) * r;
  }
}

/** A light band that sweeps across a box every `period` seconds (old `.sheen`). Cut to its rounded-capsule box by its own
 *  mesh (no stencil mask: stencil masks on iOS Metal corrupted adjacent cards and triggered per-frame batch rebuilds). */
export class Sheen extends Container {
  private mesh: Mesh;
  private w = 0;
  private h = 0;
  constructor(w: number, h: number, public period: number = uiLook.sheen.period, public delay: number = uiLook.sheen.delay, alpha: number = uiLook.sheen.alpha) {
    super({ label: "sheen" });
    this.mesh = new Mesh({ geometry: makePillGeometry(), texture: band() });
    this.mesh.blendMode = "add";
    this.mesh.alpha = alpha;
    this.mesh.renderable = false;
    this.addChild(this.mesh);
    this.resize(w, h);
  }
  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    if (w <= 0 || h <= 0) {
      this.mesh.renderable = false;
      return;
    }
    writePill(this.mesh.geometry.positions, w, h);
    this.mesh.geometry.getBuffer("aPosition").update();
  }
  /** Position by the clock: crosses between 62 % and 90 % of the period (old keyframes). */
  tick(now: number): void {
    const SH = uiLook.sheen;
    const u = (((now / 1000 - this.delay) % this.period) + this.period) % this.period / this.period;
    const p = u < SH.from ? 0 : u > SH.to ? 1 : (u - SH.from) / SH.span;
    const on = this.w > 0 && this.h > 0 && p > 0 && p < 1;
    if (this.mesh.renderable !== on) this.mesh.renderable = on;
    if (!on) return;
    const cx = -this.w * SH.startK + p * this.w * SH.travelK;
    const cy = this.h / 2;
    const bw = Math.max(1, this.w * SH.widthK);
    const bh = Math.max(1, this.h * SH.heightK * Math.cos(SH.skewX));
    const tan = Math.tan(SH.skewX);
    const pos = this.mesh.geometry.positions, uvs = this.mesh.geometry.uvs;
    for (let i = 0; i < pos.length; i += 2) {
      const dy = pos[i + 1] - cy;
      uvs[i] = (pos[i] - cx - dy * tan) / bw + 0.5;
      uvs[i + 1] = dy / bh + 0.5;
    }
    this.mesh.geometry.getBuffer("aUV").update();
  }
}

let stripeTex: Texture | null = null;
function stripeTile(): Texture {
  if (stripeTex) return stripeTex;
  const S = uiLook.stripes;
  const cv = document.createElement("canvas");
  cv.width = Math.ceil(S.period);
  cv.height = S.h;
  const c = cv.getContext("2d")!;
  for (const i of S.repeats) {
    const x0 = i * S.len * S.dirX, y0 = i * S.len * S.dirY;
    const g = c.createLinearGradient(x0, y0, x0 + S.len * S.dirX, y0 + S.len * S.dirY);
    for (const [at, a] of S.stops) g.addColorStop(at, rgba("white", a * S.alpha));
    c.fillStyle = g;
    c.fillRect(0, 0, cv.width, cv.height);
  }
  const source = canvasSource(cv, 1, { addressModeU: "repeat", addressModeV: "clamp-to-edge" });
  stripeTex = new Texture({ source });
  return stripeTex;
}

/** The light stripes that run over a progress bar's fill, cut to its rounded-capsule shape by its own mesh (no stencil mask:
 *  eliminates 2 NineSlice stencil passes per bar on every frame). `fit` takes the fill's box. */
export class Stripes extends Container {
  private mesh: Mesh;
  private fw = 0;
  private fh = 0;
  private dx = 0;
  constructor(_tone: Parameters<typeof jelly>[2], _h: number) {
    super({ label: "stripes" });
    this.mesh = new Mesh({ geometry: makePillGeometry(), texture: stripeTile() });
    this.mesh.renderable = false;
    this.addChild(this.mesh);
  }
  fit(x: number, y: number, w: number, h: number): void {
    const I = uiLook.stripes.inset;
    const fw = Math.max(0, w - 2 * I), fh = Math.max(0, h - 2 * I);
    this.fw = fw;
    this.fh = fh;
    this.mesh.position.set(x + I, y + I);
    const on = fw > 0 && fh > 0;
    this.mesh.renderable = on;
    if (!on) return;
    writePill(this.mesh.geometry.positions, fw, fh);
    this.mesh.geometry.getBuffer("aPosition").update();
    this.writeUv();
  }
  private writeUv(): void {
    if (this.fw <= 0 || this.fh <= 0) return;
    const period = Math.ceil(uiLook.stripes.period);
    const pos = this.mesh.geometry.positions, uvs = this.mesh.geometry.uvs;
    for (let i = 0; i < pos.length; i += 2) {
      uvs[i] = pos[i] / period - this.dx;
      uvs[i + 1] = pos[i + 1] / this.fh;
    }
    this.mesh.geometry.getBuffer("aUV").update();
  }
  /** `t`: seconds of the clock */
  tick(t: number): void {
    this.dx = ((t / uiLook.stripes.flowS) % 1 + 1) % 1;
    this.writeUv();
  }
}

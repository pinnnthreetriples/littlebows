// The bricks of the hats, the wand and the bomb: a drawing in layers built from its table (design/parts/sapperArt.ts), and the
// player of motions written as tables (design/parts/sapper.ts `Track`). A motion says how far a thing moves from where it
// stands (dx, dy, deg, sx, sy, k), so one table serves every hat, and the drawing's own places and sizes stay in its table.
import { Container, Sprite, type Texture } from "pixi.js";
import { tex } from "../../core/assets";
import { D2R } from "../../fx/curves";
import { skipWhenClear } from "../../ui/pixi/clear";
import type { ArtName } from "../../design/art";
import { ease as curve } from "../../design/tokens";
import type { Track } from "../../design/parts/sapper";
import type { Frame, Layer, LayerPart } from "../../design/parts/sapperArt";

/** What a `Track` moves. */
export interface Movable { dx: number; dy: number; deg: number; sx: number; sy: number; k: number; alpha: number; roll?: number }

/** A container that remembers where it stands (`stand`) and is moved from there. */
export class Body extends Container implements Movable {
  private ox = 0;
  private oy = 0;
  stand(x: number, y: number): this {
    const dx = this.dx, dy = this.dy;
    this.ox = x;
    this.oy = y;
    this.position.set(x + dx, y + dy);
    return this;
  }
  get dx(): number { return this.x - this.ox; }
  set dx(v: number) { this.x = this.ox + v; }
  get dy(): number { return this.y - this.oy; }
  set dy(v: number) { this.y = this.oy + v; }
  get deg(): number { return this.rotation / D2R; }
  set deg(v: number) { this.rotation = v * D2R; }
  get sx(): number { return this.scale.x; }
  set sx(v: number) { this.scale.x = v; }
  get sy(): number { return this.scale.y; }
  set sy(v: number) { this.scale.y = v; }
  get k(): number { return this.scale.x; }
  set k(v: number) { this.scale.set(v); }
  private turned = 0;
  /** turned round its upright axis, degrees: the picture is flat, so it gets narrow and shows its back */
  get roll(): number { return this.turned; }
  set roll(v: number) {
    this.turned = v;
    this.scale.x = Math.cos(v * D2R);
  }
  /** back where it stands, as it was made */
  rest(): void {
    this.dx = this.dy = this.deg = 0;
    this.k = this.alpha = 1;
  }
}

/** A picture `w` × `h` px big that remembers its place and size. */
export class Part extends Sprite implements Movable {
  private kx: number;
  private ky: number;
  constructor(t: Texture, private ox: number, private oy: number, w: number, h: number, ax = 0.5, ay = 0.5) {
    super(t);
    this.anchor.set(ax, ay);
    this.kx = w / t.width;
    this.ky = h / t.height;
    this.position.set(ox, oy);
    this.scale.set(this.kx, this.ky);
  }
  stand(x: number, y: number): this {
    const dx = this.dx, dy = this.dy;
    this.ox = x;
    this.oy = y;
    this.position.set(x + dx, y + dy);
    return this;
  }
  /** another picture in its place, its longest side `size` */
  show(t: Texture, size: number): void {
    this.texture = t;
    this.kx = this.ky = size / Math.max(t.width, t.height);
    this.scale.set(this.kx, this.ky);
  }
  /** a frame of a drawn motion: `k` px of the stage in one px of its size */
  frame(f: Frame, k: number): void {
    const t = tex(f.art), s = this.k;
    this.texture = t;
    this.anchor.set(f.mid[0], f.mid[1]);
    this.kx = (f.size[0] * k) / t.width;
    this.ky = (f.size[1] * k) / t.height;
    this.k = s;
  }
  get dx(): number { return this.x - this.ox; }
  set dx(v: number) { this.x = this.ox + v; }
  get dy(): number { return this.y - this.oy; }
  set dy(v: number) { this.y = this.oy + v; }
  get deg(): number { return this.rotation / D2R; }
  set deg(v: number) { this.rotation = v * D2R; }
  get sx(): number { return this.scale.x / this.kx; }
  set sx(v: number) { this.scale.x = this.kx * v; }
  get sy(): number { return this.scale.y / this.ky; }
  set sy(v: number) { this.scale.y = this.ky * v; }
  get k(): number { return this.sx; }
  set k(v: number) { this.scale.set(this.kx * v, this.ky * v); }
  rest(): void {
    this.dx = this.dy = this.deg = 0;
    this.k = 1;
    this.alpha = 1;
  }
}

/** A light added to what is under it: a soft picture `w` × `h`, dark until a motion lights it, and not drawn while it is dark (36 of
 *  them on the standing field, each between two plain pictures: 48 of its 55 draw calls). */
export function light(t: Texture, w: number, h: number, tint?: number): Part {
  const p = new Part(t, 0, 0, w, h);
  p.blendMode = "add";
  p.alpha = 0;
  if (tint !== undefined) p.tint = tint;
  return skipWhenClear(p);
}
/** `light` of a picture of the atlas. */
export const glint = (art: ArtName, size: number): Part => light(tex(art), size, size);

/** The layers of one drawing, back to front; the drawing's (ox, oy) px is the rig's origin. */
export class Rig extends Body {
  readonly parts: Part[] = [];
  private named = new Map<LayerPart, Part[]>();
  constructor(layers: readonly Layer[], k: number, ox: number, oy: number) {
    super({ label: "rig" });
    for (const l of layers) {
      const [x, y, w, h] = l.at, [px, py] = l.pivot ?? [x + w / 2, y + h / 2];
      const p = new Part(tex(l.art), (px - ox) * k, (py - oy) * k, w * k, h * k, (px - x) / w, (py - y) / h);
      p.label = l.art;
      this.parts.push(p);
      if (l.part) this.named.set(l.part, [...(this.named.get(l.part) ?? []), p]);
    }
    this.addChild(...this.parts);
  }
  all(part: LayerPart): readonly Part[] {
    return this.named.get(part) ?? [];
  }
  one(part: LayerPart): Part | undefined {
    return this.named.get(part)?.[0];
  }
  override rest(): void {
    super.rest();
    for (const p of this.parts) p.rest();
  }
}

/** Puts a motion on the timeline from `at` on. A drawing without the part (another artist's cut) simply does not move it. */
export function play(tl: gsap.core.Timeline, el: Movable | undefined, track: Track, at = 0): void {
  if (!el) return;
  for (const [t, duration, to, ease] of track) {
    if (duration) tl.to(el, { ...to, duration, ease: ease ?? curve.linear }, at + t);
    else tl.set(el, { ...to }, at + t);
  }
}
/** One step of a motion whose end is worked out by the scene. */
export function move(tl: gsap.core.Timeline, el: Partial<Movable> | undefined, at: number, duration: number, to: Partial<Movable>, ease: string = curve.linear): void {
  if (el) tl.to(el, { ...to, duration, ease }, at);
}

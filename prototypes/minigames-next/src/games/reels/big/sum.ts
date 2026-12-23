// The sum of a big win on its gold plate: painted numbers side by side and a star after them. A place whose number has changed hops, a
// whole hundred is a punch, a light runs over it when it stands; lamps run round the plate.
import { Container, type Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../../design/art";
import { bigLook } from "../../../design/parts/reelsBig";
import { bell, clamp01, flash, lerp, mixTint, outBack, smooth } from "../../../fx/curves";
import { long } from "../digits";
import { middle, part, spr, whiteLight } from "../parts";

const D = bigLook.digit, P = bigLook.plate, L = P.lamps, TEN = 10;

export class Sum {
  /** the plate and the numbers; the lights over them */
  readonly body = new Container({ label: "bigSum" });
  readonly shine = new Container({ label: "bigSumShine" });
  private readonly plate = spr("rl_bw_plate");
  private readonly row = new Container({ label: "bigRow" });
  private readonly glow = new Container({ label: "bigRowShine" });
  private readonly pics: Texture[] = Array.from({ length: TEN }, (_, i) => part(`rl_bw_d${i}` as ArtName));
  private readonly digits: Sprite[] = [];
  private readonly hot: Sprite[] = [];
  /** what each place shows (from the right), s since it changed */
  private readonly shown: number[] = [];
  private readonly since: number[] = [];
  private readonly star = spr("rb_star", 0, 0, D.star);
  private readonly halos: Sprite[] = [];
  private readonly lamps: Sprite[] = [];
  private value = -1;
  private fit = 1;
  /** s since: the plate sprang up, a blow pressed it, a hundred came, the whole sum stood */
  private t = -1;
  private hit = -1;
  private hundred = -1;
  private stands = -1;
  private clock = 0;
  constructor() {
    this.plate.anchor.set(P.ax, P.ay);
    this.body.addChild(this.plate, this.row);
    this.row.addChild(this.star);
    for (let i = 0; i < D.most; i++) {
      const s = middle(Texture.EMPTY), h = middle(Texture.EMPTY);
      h.blendMode = "add";
      this.digits.push(s);
      this.hot.push(h);
      this.shown.push(-1);
      this.since.push(1);
      this.row.addChild(s);
      this.glow.addChild(h);
    }
    for (const [x, y] of L.at) {
      const h = middle(whiteLight(), x, y, L.halo), s = middle(whiteLight(), x, y, L.k);
      h.blendMode = s.blendMode = "add";
      this.halos.push(h);
      this.lamps.push(s);
      this.shine.addChild(h, s);
    }
    this.shine.addChild(this.glow);
    this.hide();
  }
  hide(): void {
    this.body.visible = this.shine.visible = false;
    this.t = this.hit = this.hundred = this.stands = this.value = -1;
    this.shown.fill(-1);
  }
  open(): void {
    this.t = this.clock = 0;
    this.body.visible = this.shine.visible = true;
  }
  /** a title has struck over it */
  press(): void {
    this.hit = 0;
  }
  /** the whole of it is here */
  land(): void {
    this.stands = 0;
    this.hundred = -1;
  }
  /** Shows `v`; says whether a whole hundred has come. */
  write(v: number): boolean {
    if (v === this.value) return false;
    const was = this.value, n = Math.min(D.most, long(v));
    this.value = v;
    const all = n * D.step + D.starW, left = -all / 2;
    this.fit = Math.min(1, D.room / all);
    let x = v;
    for (let i = 0; i < D.most; i++) {
      const s = this.digits[i], h = this.hot[i], g = i < n ? x % TEN : -1;
      x = Math.floor(x / TEN);
      s.visible = h.visible = i < n;
      if (g !== this.shown[i]) {
        this.shown[i] = g;
        this.since[i] = 0;
        if (g >= 0) s.texture = h.texture = this.pics[g];
      }
      s.x = h.x = left + (n - 1 - i + 0.5) * D.step;
    }
    this.star.x = left + n * D.step + D.starW / 2;
    const fresh = Math.floor(v / 100) > Math.floor(Math.max(0, was) / 100);
    if (fresh) this.hundred = 0;
    return fresh;
  }
  /** how high a place jumps `t` s after its number changed: the last ones run too fast to be seen jumping */
  private hop(i: number): number {
    return i ? -D.hop * Math.min(i, 2) * bell(this.since[i] / D.hopS) : 0;
  }
  /** `tier`: which step it is; `heat`: how near the next step, 0..1; `out`: how far it has gathered into its middle */
  step(dt: number, tier: number, heat: number, out: number): void {
    if (this.t < 0) return;
    this.t += dt;
    this.clock += dt * lerp(L.hz[tier], L.hz[L.hz.length - 1], heat);
    if (this.hit >= 0) this.hit += dt;
    if (this.hundred >= 0) this.hundred += dt;
    if (this.stands >= 0) this.stands += dt;
    const come = outBack((this.t - P.lag) / P.s, P.over), dip = this.hit < 0 ? 0 : P.dip * Math.sin(this.hit * P.dipHz) * Math.exp(-this.hit * P.dipDamp);
    const { body, shine, row, glow } = this, k = P.k * P.step[tier] * lerp(P.from, 1, come) * (1 - out);
    body.alpha = clamp01((this.t - P.lag) / P.lag);
    shine.alpha = body.alpha * (1 - out);
    body.position.set(0, P.y + dip);
    body.scale.set(k);
    body.rotation = shine.rotation = -out * bigLook.gather.turn;
    shine.position.copyFrom(body.position);
    shine.scale.copyFrom(body.scale);
    const punch = this.hundred < 0 ? 0 : clamp01(1 - this.hundred / D.punchS), last = this.stands < 0 ? 0 : clamp01(1 - this.stands / D.lastS);
    const size = this.fit * (1 + D.punch * punch * punch + D.last * last * last * last + D.breath * Math.sin(this.t * D.breathHz));
    row.y = glow.y = D.dy;
    row.scale.set(size);
    glow.scale.set(size);
    const run = this.stands < 0 ? -1 : this.stands % D.sheen.every;
    for (let i = 0; i < D.most; i++) {
      const s = this.digits[i], h = this.hot[i];
      this.since[i] += dt;
      if (!s.visible) continue;
      s.y = h.y = this.hop(i);
      s.scale.set(D.k);
      h.scale.set(D.k);
      const sheen = run < 0 ? 0 : D.sheen.a * bell((run - (D.most - i) * D.sheen.lag) / D.sheen.s);
      h.alpha = Math.min(1, D.lit * punch * punch + last + sheen);
      h.visible = h.alpha > bigLook.few;
    }
    this.star.scale.set(D.star * (1 + D.punch * (punch + last)));
    this.star.rotation = Math.sin(this.t * D.breathHz) * D.punch;
    this.blaze(heat, Math.max(last, punch));
  }
  private blaze(heat: number, all: number): void {
    const tint = mixTint(L.tint, L.hot, Math.max(heat, all)), whole = this.stands < 0 ? 0 : smooth(0, 1, this.stands / D.lastS) * (0.5 + Math.sin(this.stands * L.blink) / 2);
    for (let i = 0; i < this.lamps.length; i++) {
      const a = Math.max(lerp(L.dim, 1, flash(this.clock - i * L.step, L.pow)), all, whole), h = this.halos[i], s = this.lamps[i];
      h.tint = tint;
      s.alpha = a;
      h.alpha = a * L.haloA;
    }
  }
}

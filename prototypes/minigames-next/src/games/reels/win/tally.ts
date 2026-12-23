// The sum of a good win, great gold numbers where the field is free: it grows as the winners' stars fall into it, stands with a blow, and
// flies up into the counter. Painted numbers in a pool; every move is a function of the time since something happened.
import { Container, type Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../../design/art";
import { ONE, reelsLook } from "../../../design/parts/reels";
import { tallyLook } from "../../../design/parts/reelsTally";
import { winLook } from "../../../design/parts/reelsWin";
import { bell, clamp01, inCubic, lerp, outBack, outCubic, smooth } from "../../../fx/curves";
import { long, Places, Roll } from "../digits";
import { ember } from "../ember";
import { middle, part, spr } from "../parts";
import { shock } from "./ring";

const T = tallyLook, D = T.digit, L = T.last, F = T.fly, C = reelsLook.arch.counter, MID = reelsLook.stage.w / 2, TEN = 10;
/** what has not happened */
const NEVER = Infinity;

export class Tally {
  /** the numbers and what lies behind them; the light over them */
  readonly body = new Container({ label: "tally" });
  readonly shine = new Container({ label: "tallyShine" });
  private readonly dark = spr("rl_shade");
  private readonly glow = middle(ember());
  private readonly rays = spr("rl_vd_burst");
  private readonly row = new Container({ label: "tallyRow" });
  private readonly hotRow = new Container({ label: "tallyHot" });
  private readonly star = spr("rb_star", 0, 0, D.star);
  private readonly tail = spr("rl_fm_streak");
  private readonly hoop = middle(shock());
  private readonly pics: Texture[] = Array.from({ length: TEN }, (_, i) => part(`rl_bw_d${i}` as ArtName));
  private readonly digits: Sprite[] = [];
  private readonly hot: Sprite[] = [];
  private readonly shown: number[] = [];
  private readonly since: number[] = [];
  private readonly roll = new Roll();
  private y = 0;
  private sum = 1;
  private wide = 0;
  private value = -1;
  /** s since it sprang up, a punch, a star's knock, the whole sum, the flight's start */
  private t = 0;
  private punch: number = NEVER;
  private knock: number = NEVER;
  private stands: number = NEVER;
  private flight: number = NEVER;
  /** s since the next spin took it away */
  private left: number = NEVER;
  private done: (() => void) | null = null;
  private readonly places = new Places(D.k, D.gap);
  /** `beat`: a whole fifty has come */
  constructor(private readonly beat: () => void) {
    this.dark.tint = T.dark.tint;
    this.rays.tint = winLook.colors.warm;
    this.hoop.tint = winLook.colors.warm;
    this.tail.anchor.set(0.9, 0.5); // not-look: the light's own middle in its picture
    this.tail.rotation = -Math.PI / 2;
    for (let i = 0; i < D.most; i++) {
      const s = middle(Texture.EMPTY), h = middle(Texture.EMPTY);
      h.blendMode = "add";
      this.digits.push(s);
      this.hot.push(h);
      this.shown.push(-1);
      this.since.push(1);
      this.row.addChild(s);
      this.hotRow.addChild(h);
    }
    this.row.addChild(this.star);
    this.hoop.blendMode = this.tail.blendMode = "add";
    this.body.addChild(this.dark, this.rays, this.glow, this.row);
    this.shine.addChild(this.tail, this.hoop, this.hotRow);
    this.body.eventMode = this.shine.eventMode = "none";
    this.hide();
  }
  /** where the stars fall into it */
  get at(): { x: number; y: number } {
    return { x: MID, y: this.y };
  }
  /** Springs up at the height `y` and counts to `sum` in `s` s; resolves when it is whole. */
  count(sum: number, y: number, s: number, ease: (u: number) => number): Promise<void> {
    this.y = y;
    this.sum = sum;
    this.t = 0;
    this.value = -1;
    this.shown.fill(-1);
    this.punch = this.knock = this.stands = this.flight = this.left = NEVER;
    this.body.alpha = this.shine.alpha = 1;
    this.body.visible = this.shine.visible = true;
    this.roll.set(0);
    this.write(0);
    this.places.clear();
    this.wide = this.places.step(this.shown, 1) + D.starW;
    this.step(0);
    return this.roll.go(sum, s, ease);
  }
  hurry(): void {
    this.roll.hurry();
  }
  /** a star has fallen into it; the whole sum stands still */
  tap(): void {
    if (this.stands === NEVER) this.knock = 0;
  }
  /** the whole sum is here: one blow, nothing else moves it */
  land(): void {
    this.stands = 0;
    this.punch = this.knock = NEVER;
  }
  /** up into the counter; resolves when it is there */
  fly(): Promise<void> {
    this.flight = 0;
    return new Promise((done) => (this.done = done));
  }
  /** the next spin takes it away wherever it is: it goes out in a moment */
  stop(): void {
    if (this.left === NEVER) this.left = 0;
    this.finish();
  }
  private hide(): void {
    this.body.visible = this.shine.visible = false;
    this.flight = NEVER;
    this.finish();
  }
  private finish(): void {
    const { done } = this;
    this.done = null;
    done?.();
  }
  private write(v: number): void {
    if (v === this.value) return;
    const E = T.punch.each;
    if (this.value >= 0 && Math.floor(v / E) > Math.floor(this.value / E)) {
      this.punch = 0;
      this.beat();
    }
    this.value = v;
    let x = v;
    for (let i = 0, n = Math.min(D.most, long(v)); i < D.most; i++) {
      const s = this.digits[i], h = this.hot[i], g = i < n ? x % TEN : -1;
      x = Math.floor(x / TEN);
      s.visible = i < n;
      if (g === this.shown[i]) continue;
      this.shown[i] = g;
      this.since[i] = 0;
      if (g >= 0) s.texture = h.texture = this.pics[g];
    }
  }
  step(dt: number): void {
    if (!this.body.visible) return;
    this.t += dt;
    this.punch += dt;
    this.knock += dt;
    this.stands += dt;
    this.flight += dt;
    this.left += dt;
    if (this.left < NEVER) this.body.alpha = this.shine.alpha = Math.max(0, 1 - this.left / T.offS);
    if (this.roll.moving) {
      this.roll.step(dt);
      this.write(Math.floor(this.roll.v));
    }
    const share = clamp01(this.roll.v / this.sum), fit = 1 - Math.exp(-dt * D.fit), go = this.flight < NEVER ? clamp01(this.flight / F.s) : 0;
    this.wide = lerp(this.wide, this.places.step(this.shown, fit) + D.starW, fit);
    const hit = clamp01(1 - this.stands / L.s), punch = clamp01(1 - this.punch / T.punch.s), whole = lerp(D.grow[0], D.grow[1], share);
    const size = Math.min(D.inner / this.wide, Math.min(whole, D.room / this.wide) * lerp(T.open.from, 1, outBack(this.t / T.open.s, T.open.over)) * (1 + T.punch.k * punch * punch + T.knock.k * bell(this.knock / T.knock.s) + L.k * hit * hit * hit + (this.stands < NEVER ? L.breath * Math.sin(this.stands * L.hz) : 0)));
    // it crouches, then goes
    const down = clamp01(go / F.crouch), up = Math.pow(clamp01((go - F.crouch) / (1 - F.crouch)), F.pow), k = size * lerp(1 + F.swell * bell(down / 2), F.end, up), y = lerp(this.y + F.dip * bell(down / 2), C.y, up);
    this.place(k, y);
    this.numbers(dt, punch, hit);
    this.behind(k, y, share, hit, 1 - smooth(0, F.crouch * 2, go));
    this.trail(y, k, up);
    if (go >= 1 || this.body.alpha <= 0) this.hide();
  }
  private place(k: number, y: number): void {
    const { row, hotRow } = this;
    row.position.set(MID, y);
    row.scale.set(k);
    row.alpha = clamp01((2 * this.t) / T.open.s);
    hotRow.position.copyFrom(row.position);
    hotRow.scale.copyFrom(row.scale);
  }
  private numbers(dt: number, punch: number, hit: number): void {
    const end = this.wide / 2 - D.starW, S = L.sheen;
    for (let i = 0; i < D.most; i++) {
      const s = this.digits[i], h = this.hot[i];
      this.since[i] += dt;
      h.visible = false;
      if (!s.visible) continue;
      s.x = h.x = end - this.places.x[i];
      s.y = h.y = i ? -T.hop.y * Math.min(i, 2) * bell(this.since[i] / T.hop.s) : 0;
      const sheen = this.stands < NEVER ? S.a * bell((this.stands - (D.most - i) * S.lag) / S.s) : 0;
      h.alpha = Math.min(1, T.punch.white * punch * punch + L.white * hit * hit + sheen);
      h.visible = h.alpha > 0.01; // not-look: under this it is not seen
    }
    this.star.x = end + D.starW / 2;
    this.star.scale.set(D.star * (1 + 2 * T.punch.k * hit));
    this.star.rotation = Math.sin(this.t * L.hz) * T.punch.k;
  }
  /** what it stands in the light of; `a`: how much of it is left as it leaves */
  private behind(k: number, y: number, share: number, hit: number, a: number): void {
    const { dark, glow, rays } = this, on = a * clamp01(this.t / T.open.s), w = this.wide * k, h = this.pics[0].height * k, G = T.glow, beat = 1 + G.pulse * (share * Math.sin(this.t * G.hz) + hit);
    dark.position.set(MID, y);
    glow.position.set(MID, y);
    rays.position.set(MID, y);
    dark.setSize(w * T.dark.w, h * T.dark.h);
    dark.alpha = T.dark.a * on;
    glow.setSize(w * G.w * beat, h * G.h * beat);
    glow.alpha = on * Math.min(1, lerp(G.a[0], G.a[1], share) + hit);
    rays.scale.set(T.rays.k * k * beat * (ONE.x + hit / 2));
    rays.rotation = T.rays.turn * this.t;
    rays.alpha = on * lerp(T.rays.a[0], T.rays.a[1], share);
  }
  /** the ring of the blow; the light it leaves behind as it goes up */
  private trail(y: number, k: number, up: number): void {
    const { hoop, tail } = this, H = T.hoop, u = this.stands / H.s;
    hoop.visible = u < 1;
    if (hoop.visible) {
      hoop.position.set(MID, y);
      hoop.scale.set(lerp(H.from, H.to, outCubic(u)));
      hoop.alpha = H.a * (1 - u) ** 2;
    }
    tail.visible = up > 0;
    if (!tail.visible) return;
    tail.position.set(MID, y + F.under * k);
    tail.scale.set(F.tail[0] * bell(up * 0.75), F.tail[1] * k); // not-look: it is longest near the end of the way
    tail.alpha = F.tailA * inCubic(2 * up);
  }
}

// «+5 %» that leaps out of a caught gear, in the painted gold numbers of the big win; and the same numbers in a row, for the sum on the plate.
import { Container, type Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../../design/art";
import { reelsLook } from "../../../design/parts/reels";
import { gearsLook } from "../../../design/parts/reelsGears";
import { approach, clamp01, lerp, outBack, outCubic } from "../../../fx/curves";
import { middle, part, spr } from "../parts";

const S = gearsLook.score, D = gearsLook.last.digits, W = reelsLook.stage.w, TEN = 10;
interface Pop { box: Container; t: number; x: number; y: number; k: number; turn: number; push: number; up: number }

export class Scores extends Container {
  private readonly pops: Pop[] = [];
  constructor(n: number, value: number) {
    super({ label: "scores" });
    for (let i = 0; i < n; i++) {
      const box = new Container(), plus = spr("rl_ct_plus", 0, 0, S.plus), num = spr(`rl_bw_d${value}` as ArtName), pct = spr("rl_ct_pct", 0, 0, S.pct);
      const a = plus.width, b = num.width, c = pct.width, all = a + b + c + 2 * S.gap;
      plus.x = -all / 2 + a / 2;
      num.x = -all / 2 + a + S.gap + b / 2;
      pct.x = all / 2 - c / 2;
      box.addChild(plus, pct, num);
      box.visible = false;
      this.pops.push({ box, t: -1, x: 0, y: 0, k: 1, turn: 0, push: 0, up: 0 });
      this.addChild(box);
    }
  }
  /** is any of them seen */
  get read(): boolean {
    for (let i = 0; i < this.pops.length; i++) if (this.pops[i].t >= 0) return true;
    return false;
  }
  clear(): void {
    for (const p of this.pops) {
      p.t = -1;
      p.box.visible = false;
    }
  }
  /** `u` 0 to 1: how late a catch it is, the later the bigger; `roof`: no higher than this */
  leap(i: number, x: number, y: number, u: number, roof: number): void {
    const p = this.pops[i % this.pops.length];
    p.t = 0;
    p.x = Math.max(S.edge, Math.min(W - S.edge, x + (x < W / 2 ? S.aside : -S.aside)));
    p.y = Math.max(roof + S.roof + S.rise, y - S.up);
    p.push = p.up = 0;
    p.k = lerp(S.k[0], S.k[1], u);
    p.turn = (i % 2 ? 1 : -1) * S.tilt;
    this.part(i, roof);
  }
  /** those that stand in the way of the new one go up over it, the newest first */
  private part(i: number, roof: number): void {
    for (let a = i - 1; a >= 0; a--) {
      const old = this.pops[a];
      if (old.t < 0) continue;
      for (let b = i; b > a; b--) {
        const n = this.pops[b], tall = S.h * Math.max(n.k, S.k[0]) * 1.2; // not-look: with the air between two of them
        if (n.t < 0 || Math.abs(n.x - old.x) > S.w || Math.abs(n.y - n.push - (old.y - old.push)) > tall) continue;
        old.push = old.y - (n.y - n.push - tall);
      }
      // there is no more room over it, or newer ones are enough
      if (i - a >= S.most || old.y - old.push < roof + S.roof + S.rise) old.t = Math.max(old.t, S.s - S.fade);
    }
  }
  /** the plate is coming: they make room for it */
  hurry(): void {
    for (const p of this.pops) if (p.t >= 0) p.t = Math.max(p.t, S.s - S.fade - S.last);
  }
  step(dt: number): void {
    for (let i = 0; i < this.pops.length; i++) {
      const p = this.pops[i];
      if (p.t < 0) continue;
      p.t += dt;
      const { box } = p, out = clamp01((S.s - p.t) / S.fade);
      box.visible = p.t < S.s;
      if (!box.visible) p.t = -1;
      p.up = approach(p.up, p.push, S.push, dt);
      box.position.set(p.x, p.y - p.up - S.rise * outCubic(p.t / S.s));
      box.scale.set(p.k * lerp(S.from, 1, outBack(p.t / S.inS, S.over)) * lerp(0.6, 1, out)); // not-look: it shrinks a little as it goes
      box.rotation = p.turn * outCubic(p.t / S.inS);
      box.alpha = out;
    }
  }
}

/** The sum in a row: «+15 %», «100 %». */
export class SumRow extends Container {
  /** the same, added over it when it is struck */
  readonly hot = new Container({ label: "sumHot" });
  private readonly nums: Texture[] = Array.from({ length: TEN }, (_, i) => part(`rl_bw_d${i}` as ArtName));
  private readonly rows: Sprite[][] = [this as Container, this.hot].map((c) => {
    const set: Sprite[] = [spr("rl_ct_plus"), middle(Texture.EMPTY), middle(Texture.EMPTY), middle(Texture.EMPTY), spr("rl_ct_pct")];
    c.addChild(...set);
    return set;
  });
  /** how wide it is now, units */
  wide = 0;
  constructor() {
    super({ label: "sum" });
    for (const s of this.rows[1]) s.blendMode = "add";
  }
  write(v: number, plus: boolean): void {
    const n = v >= 100 ? 3 : v >= TEN ? 2 : 1, WIDE = reelsLook.digit.wide;
    let all = (plus ? D.plus : 0) + D.pct;
    for (let i = 0, x = v; i < n; i++, x = Math.floor(x / TEN)) all += WIDE[x % TEN] + D.gap;
    this.wide = all;
    for (let r = 0; r < 2; r++) {
      const row = this.rows[r];
      // from the right to the left, each as wide as it is drawn
      let x = all / 2 - D.pct, left = v;
      row[0].visible = plus;
      row[0].x = -all / 2 + D.plus / 2;
      for (let i = 0; i < 3; i++) {
        const s = row[1 + i];
        s.visible = i < n;
        if (!s.visible) continue;
        const d = left % TEN, p = row[n - i];
        p.texture = this.nums[d];
        p.x = x - D.gap - WIDE[d] / 2;
        x -= D.gap + WIDE[d];
        left = Math.floor(left / TEN);
      }
      row[4].x = all / 2 - D.pct / 2;
    }
  }
}

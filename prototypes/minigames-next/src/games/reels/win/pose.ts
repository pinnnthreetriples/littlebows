// How each of the eight symbols lives while its win stands. A pose is a function of the time: it moves the whole symbol (`mx`, `my`, `turn`,
// `kx`, `ky`) and bends its picture point by point (`put`), so that one drawing slams, flutters, swells, gallops and turns.
import type { Sym } from "../../../design/parts/reels";
import { winLook } from "../../../design/parts/reelsWin";
import { clamp01, hump, inCubic, lerp, smooth, TAU } from "../../../fx/curves";

const A = winLook.acts;

export class Pose {
  /** where `put` has put the point */
  x = 0;
  y = 0;
  mx = 0;
  my = 0;
  turn = 0;
  kx = 1;
  ky = 1;
  /** where in its beat it is, 0..1; the value that leads the act */
  q = 0;
  lead = 0;
  private id: Sym = "seven";
  private live = 0;
  private t = 0;
  private a = 0;
  private b = 0;
  private c = 0;
  /** `t`: s since it began to live; `live`: how much of its act there is, 0..1 */
  set(id: Sym, t: number, live: number): void {
    this.id = id;
    this.live = live;
    this.t = Math.max(0, t);
    this.mx = this.my = this.turn = this.a = this.b = this.c = this.lead = 0;
    this.kx = this.ky = 1;
    this.q = (this.t / A[id].s) % 1;
    switch (id) {
      case "seven": return this.seven();
      case "fan": return this.fan();
      case "gram": return this.gram();
      case "horse": return this.horse();
      case "key": return this.key();
      case "rose": return this.rose();
      case "masks": return this.masks();
      case "bird": return;
    }
  }
  /** a point of the picture (units from its middle) as the act bends it: into `x`, `y` */
  put(x: number, y: number): void {
    this.x = x;
    this.y = y;
    if (this.live <= 0) return;
    switch (this.id) {
      case "seven":
        this.x += this.a * (A.seven.foot - y);
        return;
      case "fan": return this.fold(x, y);
      case "gram": return this.horn(x, y);
      case "horse": return this.gallop(x, y);
      case "key": return this.lock(x, y);
      case "rose": return this.bloom(x, y);
      case "masks": return this.sad(x, y);
      case "bird": return;
    }
  }

  // ---- it jumps, hangs, slams; the blow runs up it like a jelly ----
  private seven(): void {
    const S = A.seven, { q, live } = this, up = smooth(0, S.up, q) - inCubic((q - S.fall) / (S.at - S.fall)), r = (q - S.at) * S.s, hit = r < 0 ? 0 : Math.exp(-r * S.damp) * Math.cos(r * S.hz);
    this.turn = S.lean * up * live;
    this.kx = 1 + live * (S.grow * up + S.squash * hit);
    this.ky = 1 + live * (S.grow * up - S.squash * hit);
    this.my = -S.hop * up * live + S.foot * (1 - this.ky);
    this.a = r < 0 ? 0 : live * S.jelly * Math.exp(-r * S.damp) * Math.sin(r * S.hz);
  }
  // ---- it folds to its ruby and opens ----
  private fan(): void {
    const F = A.fan, { q, live } = this, u = q / F.at, go = clamp01(u);
    this.a = live * (u < 1 ? -F.shut * Math.sin(go * F.beats * Math.PI) ** 2 : F.wide * hump((q - F.at) / (1 - F.at)));
    this.turn = live * F.tilt * Math.sin((this.t / F.s) * Math.PI);
    this.my = -live * F.lift * Math.sin(go * Math.PI);
    this.b = live * F.tassel * Math.sin(this.t * F.tasselHz);
  }
  private fold(x: number, y: number): void {
    const F = A.fan, [px, py] = F.pivot, dx = x - px, dy = y - py, r = Math.hypot(dx, dy), w = smooth(F.soft / 2, -F.soft, dy), low = smooth(0, F.soft, dy);
    const a = Math.atan2(dx, -dy), to = a * (1 + this.a) + this.live * F.ripple * Math.sin(a * F.rippleK - this.t * F.rippleHz) * w, far = r * (1 - this.a * F.stretch);
    this.x = lerp(x, px + Math.sin(to) * far, w) + this.b * low * (dy / (2 * F.pivot[1]));
    this.y = lerp(y, py - Math.cos(to) * far, w);
  }
  // ---- the horn swells with every beat, a strong one, a weak one ----
  private gram(): void {
    const G = A.gram, { live } = this, n = Math.floor(this.t / G.s), odd = n % 2, k = Math.exp(-this.q * G.s * G.damp) * smooth(0, 0.09, this.q) * (odd ? G.weak : 1); // not-look: a beat's soft edge
    this.lead = k;
    this.a = live * G.swell * k;
    this.b = live * G.squash * k;
    this.c = live * G.twist * k * (odd ? -1 : 1);
    this.turn = live * G.tilt * k * (odd ? 1 : -1);
  }
  private horn(x: number, y: number): void {
    const G = A.gram, [hx, hy] = G.horn, dx = x - hx, dy = y - hy, r = Math.hypot(dx, dy), w = smooth(G.r * (1 + G.soft), G.r, r), k = 1 + this.a * w, s = this.c * w * (1 - r / (2 * G.r));
    this.x = hx + (dx - dy * s) * k;
    this.y = hy + (dy + dx * s) * k;
    this.y += this.b * (G.floor - this.y) * smooth(-hy / 2, -hy, y + G.r / 2);
  }
  // ---- up and down the pole, the legs and the tail after it ----
  private horse(): void {
    const H = A.horse, w = (this.t / H.s) * TAU, { live } = this;
    this.lead = Math.sin(w);
    this.a = -live * H.rise * this.lead;
    this.b = live * H.rock * Math.cos(w);
    this.c = live * Math.sin(w - 1); // not-look: a part of the turn late
  }
  private gallop(x: number, y: number): void {
    const H = A.horse, leg = smooth(H.legY, 3 * H.legY, y), tail = smooth(H.tailX, 2 * H.tailX, x) * (1 - leg), head = smooth(0, -2 * H.tailX, x) * smooth(0, H.tailX, y);
    const bx = x + this.c * H.legs * leg * Math.max(-1, Math.min(1, x / H.split)), by = y + this.c * H.tail * tail - this.c * H.head * head;
    this.x = bx - by * this.b;
    this.y = by + bx * this.b + this.a;
  }
  // ---- round its own shaft, a click ----
  private key(): void {
    const K = A.key, { q, live } = this, u = smooth(0, 1, (q - K.from) / (K.at - K.from)), r = (q - K.at) * K.s, kick = r < 0 ? 0 : Math.exp(-r * K.damp) * Math.sin(r * K.hz);
    const c = Math.cos(u * TAU);
    this.a = lerp(1, Math.abs(c) < K.thin ? (c < 0 ? -K.thin : K.thin) : c, live);
    this.turn = live * (K.kick * kick - K.back * hump(q / (2 * K.from)));
    this.my = -live * K.bob * Math.sin(u * Math.PI);
    this.lead = r < 0 ? 0 : clamp01(r / winLook.keyGlow.s);
  }
  private lock(x: number, y: number): void {
    const K = A.key, [ax, ay] = K.axis, along = x * ax + y * ay, across = -x * ay + y * ax - K.off, w = across * this.a + K.off;
    this.x = along * ax - w * ay;
    this.y = along * ay + w * ax;
  }
  // ---- it opens under the glass ----
  private rose(): void {
    const R = A.rose, w = this.q * TAU, { live } = this;
    this.lead = (1 - Math.cos(w)) / 2;
    this.a = live * R.swell * this.lead;
    this.b = live * R.swirl * Math.sin(w);
    this.kx = this.ky = 1 + live * R.breath * this.lead;
    this.my = -live * R.bob * this.lead;
  }
  private bloom(x: number, y: number): void {
    const R = A.rose, [mx, my] = R.mid, dx = x - mx, dy = y - my, w = smooth(R.r + R.soft, R.r, Math.hypot(dx, dy)), k = 1 + this.a * w, s = this.b * w;
    this.x = mx + (dx - dy * s) * k;
    this.y = my + (dy + dx * s) * k;
  }
  // ---- the two take turns; `lead`: the merry one is in front (1) or the sad one (-1) ----
  private masks(): void {
    const M = A.masks, { live } = this, w = this.q * TAU;
    this.lead = live * Math.sin(w) * (1 - Math.abs(Math.cos(w)) / 4);
    this.a = Math.max(0, -this.lead);
    this.turn = -M.sway * this.lead;
  }
  private sad(x: number, y: number): void {
    const M = A.masks, [mx, my] = M.sad, dx = x - mx, dy = y - my, w = smooth(M.r + M.soft, M.r, Math.hypot(dx, dy)), k = 1 + M.grow * this.a * w, s = M.tilt * this.a * w;
    this.x = mx + (dx - dy * s) * k + M.out * this.a * w;
    this.y = my + (dy + dx * s) * k - M.up * this.a * w + this.live * M.ribbon * (1 - w) * Math.sin(x * M.ribbonK + this.t * M.ribbonHz);
  }
}

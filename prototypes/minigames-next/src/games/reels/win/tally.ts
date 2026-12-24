// The sum of a good win, great gold numbers where the field is free: it runs up faster and faster as the winners' stars fall into it, holds its breath a
// little under the whole, trembles, the last number falls with a blow, and it flies up into the counter. Painted numbers in a pool; every move is a function of the time since something happened.
import { Container, type Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../../design/art";
import { ONE, reelsLook } from "../../../design/parts/reels";
import { tallyLook } from "../../../design/parts/reelsTally";
import { winLook } from "../../../design/parts/reelsWin";
import { bell, clamp01, inCubic, inQuad, lerp, mixTint, outBack, outCubic, outQuad, smooth } from "../../../fx/curves";
import { long, Places, Roll } from "../digits";
import { middle, part, spr } from "../parts";
import { light } from "./lights";
import { deep } from "./room";

const T = tallyLook, D = T.digit, L = T.last, H = T.hang, Q = T.fall, F = T.fly, X = T.crown, M = T.small, S = T.snug, R = T.room, C = reelsLook.arch.counter, MID = reelsLook.stage.w / 2, TEN = 10;
/** what has not happened */
const NEVER = Infinity;
/** how bright a blow still is `t` s after it */
const blow = (t: number): number => (t < 0 ? 0 : (1 - clamp01((t - R.blow.hold) / R.blow.out)) ** 2);

export class Tally {
  /** the numbers and what lies behind them; the light over them */
  readonly body = new Container({ label: "tally" });
  readonly shine = new Container({ label: "tallyShine" });
  private readonly dark = middle(light("warm"));
  private readonly glow = middle(light("warm"));
  private readonly rays = spr("rl_vd_burst");
  private readonly row = new Container({ label: "tallyRow" });
  private readonly hotRow = new Container({ label: "tallyHot" });
  private readonly star = spr("rb_star", 0, 0, D.star);
  private readonly rim = spr("rb_star", 0, 0, D.star);
  private readonly plus = spr("rl_ct_plus", 0, 0, M.plusK);
  /** the word of a good win, over the sum; the white of its blow; s since it fell */
  private readonly word = spr("rl_w_cool");
  private readonly hotWord = spr("rl_w_cool");
  private crowned: number = NEVER;
  private wordY = 0;
  /** how high a place on the reels is; the sum is so much smaller where that is low; the height it was given */
  private cell = 0;
  private snug = 1;
  private asked = 0;
  /** a small win's: it stands on its line at once */
  private small = false;
  private x: number = MID;
  private readonly tail = spr("rl_fm_streak");
  private readonly hoop = middle(light("hoop"));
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
  /** how big a win it is, 0..1 */
  private share = 1;
  /** s since it sprang up; since it holds its breath, since its last number falls (not yet: `NEVER`); a punch, a star's knock, the whole sum, the flight's start */
  private t = 0;
  private hangs: number = NEVER;
  private falls: number = NEVER;
  private punch: number = NEVER;
  private knock: number = NEVER;
  private stands: number = NEVER;
  private flight: number = NEVER;
  /** s since the next spin took it away */
  private left: number = NEVER;
  private done: (() => void) | null = null;
  private whole: (() => void) | null = null;
  private readonly places = new Places(D.k, D.gap);
  /** `beat`: an eighth of it has come */
  constructor(private readonly beat: () => void) {
    this.dark.tint = T.dark.tint;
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
    this.rim.tint = D.rim.tint;
    this.row.addChildAt(this.rim, 0);
    this.row.addChild(this.star, this.plus);
    this.hoop.blendMode = this.tail.blendMode = this.hotWord.blendMode = "add";
    this.body.addChild(this.dark, this.rays, this.glow, this.row, this.word);
    this.shine.addChild(this.tail, this.hoop, this.hotRow, this.hotWord);
    this.body.eventMode = this.shine.eventMode = "none";
    this.hide();
  }
  /** how far from its middle its two ends are now */
  get half(): number {
    return (this.wide * this.row.scale.x) / 2;
  }
  /** where the stars fall into it */
  get at(): { x: number; y: number } {
    return { x: this.x, y: this.y };
  }
  /** Springs up at the height `y` in the light `hue` (`ring`: of its blow) and runs up to `sum` in `s` s, then holds its breath and its last number falls; resolves as that strikes. `share`: how big a win it is, 0..1. */
  count(sum: number, y: number, s: number, share: number, hue: number, ring: number): Promise<void> {
    this.small = false;
    const first = Math.min(sum - 1, Math.ceil(sum * T.open.first));
    this.open(sum, MID, y, share, hue, ring, first);
    void this.roll.go(Math.min(sum - 1, Math.floor(sum * H.at)), s, inQuad).then(() => this.hangs === NEVER && (this.hangs = 0));
    this.step(0);
    return new Promise((done) => (this.whole = done));
  }
  /** A win too small for a count: the whole of it springs up at (x, y), on its line. */
  pop(sum: number, x: number, y: number, hue: number, ring: number): void {
    this.small = true;
    this.open(sum, x, y, 0, hue, ring, sum);
    this.stands = 0;
    this.step(0);
  }
  /** the winners are lit by gold: none of their light behind the numbers, it would be a grey brown there */
  gilt = false;
  /** how much of the room's light there is to be: it climbs with the sum, holds its breath with it, and is whole when that has struck, or none runs */
  get light(): number {
    if (!this.runs) return 1;
    return this.falls < NEVER || this.hangs < NEVER ? R.low : lerp(R.from, 1, this.far);
  }
  /** and how far the losers and the drums are lit by it */
  get climb(): number {
    return this.runs && this.falls === NEVER && this.hangs === NEVER ? R.climb * this.far : 0;
  }
  private get runs(): boolean {
    return this.body.visible && !this.small && this.stands === NEVER && this.left === NEVER;
  }
  /** how far the sum has run, 0..1, slower at first */
  private get far(): number {
    return clamp01(this.value / (this.sum * H.at)) ** R.pow;
  }
  /** how bright its blow is now, 0..1: the word is a greater one than the number under it */
  get flash(): number {
    const B = R.blow, on = this.body.visible && this.left === NEVER && this.stands < NEVER ? blow(this.stands) : 0;
    if (this.small) return B.small * on;
    return this.crowned < NEVER ? Math.max(B.first * on, blow(this.crowned - X.fall.s)) : lerp(B.k[0], B.k[1], this.share) * on;
  }
  /** a good win's word strikes, its middle at the height `y` */
  crown(y: number): void {
    const up = this.asked - y;
    // over a smaller sum it stands nearer to it, in a row of its own it stays there
    this.wordY = Math.abs(up - X.y) < 1 ? this.y - up * this.snug : y;
    this.crowned = X.fall.s - X.strike;
  }
  /** The reels begin at the height `top`, a place on them is `cell` high now: what stands on them goes with them. */
  place(top: number, cell: number): void {
    const k = cell / this.cell, was = this.y;
    this.cell = cell;
    this.snug = lerp(1, S.k, this.low);
    if (!this.body.visible) return;
    this.y = top + (was - top) * k;
    this.wordY += this.y - was;
  }
  /** how low the places are, 0..1 */
  private get low(): number {
    return clamp01((S.from - this.cell) / (S.from - S.to));
  }
  private open(sum: number, x: number, y: number, share: number, hue: number, ring: number, first: number): void {
    this.x = x;
    this.asked = y;
    // its foot stays clear of the console's crest
    this.y = this.small ? y : y - S.up * clamp01(2 * this.low);
    this.sum = sum;
    this.share = share;
    this.crowned = NEVER;
    this.plus.visible = this.small;
    this.t = 0;
    this.value = -1;
    this.shown.fill(-1);
    this.hangs = this.falls = this.punch = this.knock = this.stands = this.flight = this.left = NEVER;
    this.body.alpha = this.shine.alpha = 1;
    this.body.visible = this.shine.visible = true;
    this.hoop.tint = ring;
    this.glow.tint = mixTint(T.glow.tint, deep(hue), this.gilt ? 0 : T.glow.hue);
    this.rays.tint = mixTint(winLook.colors.white, hue, T.rays.tint);
    this.roll.set(first);
    this.write(first);
    this.places.clear();
    this.wide = this.places.step(this.shown, 1) + this.extra;
  }
  /** what stands beside the digits: the star, a plus */
  private get extra(): number {
    return D.starW + (this.small ? M.plus : 0);
  }
  /** the whole of it at once: only its last number still falls */
  hurry(): void {
    this.roll.hurry();
    if (this.falls === NEVER) this.hangs = H.s;
  }
  /** a star has fallen into it; the whole sum stands still */
  tap(): void {
    if (this.stands === NEVER) this.knock = 0;
  }
  /** the last number has struck: nothing else moves it */
  private land(): void {
    this.stands = 0;
    this.falls = this.hangs = this.punch = this.knock = NEVER;
    const { whole } = this;
    this.whole = null;
    whole?.();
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
    const E = this.sum / T.punch.parts;
    if (this.value >= 0 && v < this.sum && Math.floor(v / E) > Math.floor(this.value / E)) {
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
    this.crowned += dt;
    if (this.left < NEVER) this.body.alpha = this.shine.alpha = Math.max(0, 1 - this.left / T.offS);
    if (this.roll.moving) {
      this.roll.step(dt);
      this.write(Math.floor(this.roll.v));
    } else if (this.hangs < NEVER) {
      this.hangs += dt;
      if (this.hangs >= H.s) {
        this.hangs = NEVER;
        this.falls = 0;
        this.write(this.sum);
      }
    } else if (this.falls < NEVER && (this.falls += dt) >= Q.s) this.land();
    const share = clamp01(this.value / this.sum), fit = 1 - Math.exp(-dt * D.fit), go = this.flight < NEVER ? clamp01(this.flight / (this.small ? M.flyS : F.s)) : 0, hang = this.hangs < NEVER ? clamp01(this.hangs / H.s) : 0, draw = 1 - lerp(H.draw[0], H.draw[1], this.share) * outQuad(hang);
    this.wide = lerp(this.wide, this.places.step(this.shown, fit) + this.extra, fit);
    const still = this.stands < NEVER;
    const hit = clamp01(1 - this.stands / L.s), punch = clamp01(1 - this.punch / T.punch.s), full = lerp(D.grow[1], D.grow[2], this.share), whole = this.snug * (this.small ? M.k : lerp(full * D.grow[0], full, share)), O = this.small ? M : T.open;
    const ring = still ? L.k * Math.exp(-this.stands * L.damp) * Math.cos(this.stands * L.w) : 0;
    const size = draw * Math.min(D.inner / this.wide, Math.min(whole, D.room / this.wide) * lerp(O.from, 1, outBack(this.t / O.s, O.over)) * (1 + T.punch.k * punch * punch + T.knock.k * bell(this.knock / T.knock.s) + (still ? L.breath * Math.sin(this.stands * L.hz) : 0))) * (this.falls < NEVER ? lerp(Math.min(Q.from, Q.most / (this.wide * Math.min(whole, D.room / this.wide))), 1, clamp01(this.falls / Q.s) ** Q.pow) : 1);
    // it crouches, then goes
    const down = clamp01(go / F.crouch), up = Math.pow(clamp01((go - F.crouch) / (1 - F.crouch)), F.pow), k = size * lerp(1 + F.swell * bell(down / 2), F.end, clamp01(up / F.small)), y = lerp(this.y + F.dip * bell(down / 2), C.y, up), x = lerp(this.x, C.x, up), away = 1 - smooth(0, F.crouch * 2, go);
    this.put(k, x, y, ring, hang);
    this.numbers(dt, punch, hit);
    this.behind(k, x, y, share * lerp(1, H.low, hang), hit, away);
    this.trail(x, y, k, up);
    this.sign();
    // the counter has it a frame after it is told: till then it is seen here
    if (go >= 1 && this.done) this.finish();
    else if (go >= 1 || this.body.alpha <= 0) this.hide();
  }
  /** `ring`: how it gives under its own blow; `hang`: how far it is into its breath: it trembles */
  private put(k: number, x: number, y: number, ring: number, hang: number): void {
    const { row, hotRow } = this, a = H.shake * hang;
    row.position.set(x + a * Math.sin(this.t * H.hz[0]), y + a * Math.sin(this.t * H.hz[1]));
    row.scale.set(k * (1 + ring * 0.6), k * (1 - ring)); // not-look: it widens less than it flattens
    row.alpha = clamp01((this.t - T.open.wait) / T.open.inS);
    hotRow.position.copyFrom(row.position);
    hotRow.scale.copyFrom(row.scale);
  }
  private numbers(dt: number, punch: number, hit: number): void {
    const end = this.wide / 2 - D.starW, Z = L.sheen;
    for (let i = 0; i < D.most; i++) {
      const s = this.digits[i], h = this.hot[i];
      this.since[i] += dt;
      h.visible = false;
      if (!s.visible) continue;
      s.x = h.x = end - this.places.x[i];
      s.y = h.y = i ? -T.hop.y * Math.min(i, 2) * bell(this.since[i] / T.hop.s) : 0;
      const sheen = this.stands < NEVER ? Z.a * bell((this.stands - (D.most - i) * Z.lag) / Z.s) : 0;
      h.alpha = Math.min(1, T.punch.white * punch * punch + L.white * hit * hit + sheen);
      h.visible = h.alpha > 0.01; // not-look: under this it is not seen
    }
    if (this.small) this.plus.x = (M.plus - this.wide) / 2;
    this.star.x = end + D.starW / 2;
    this.star.scale.set(D.star * (1 + 3 * T.punch.k * hit));
    this.star.rotation = Math.sin(this.t * L.hz) * T.punch.k + 2 * T.punch.k * hit;
    this.rim.x = this.star.x;
    this.rim.rotation = this.star.rotation;
    this.rim.scale.set(this.star.scale.x * D.rim.k);
  }
  /** what it stands in the light of; `a`: how much of it is left as it leaves */
  private behind(k: number, x: number, y: number, share: number, hit: number, a: number): void {
    const { dark, glow, rays } = this, on = a * clamp01(this.t / T.open.s), soon = a * clamp01(this.t / T.open.inS), w = this.wide * k, h = this.pics[0].height * k, G = T.glow, beat = 1 + G.pulse * (share * Math.sin(this.t * G.hz) + hit);
    dark.position.set(x, y);
    glow.position.set(x, y);
    rays.position.set(x, y);
    dark.setSize(w * (this.small ? M.dark[0] : T.dark.w), h * (this.small ? M.dark[1] : T.dark.h));
    dark.alpha = T.dark.a * soon * (1 - T.dark.lit * this.flash);
    glow.setSize(w * G.w * beat, h * G.h * beat);
    glow.alpha = on * Math.min(1, lerp(G.a[0], G.a[1], share) + G.hit * Math.max(hit, this.flash));
    rays.scale.set((this.small ? M.rays : ONE.x) * T.rays.k * k * beat * (ONE.x + hit / 2));
    rays.rotation = T.rays.turn * this.t;
    rays.alpha = on * lerp(T.rays.a[0], T.rays.a[1], share);
  }
  /** the ring of the blow; the light it leaves behind as it goes up */
  private trail(x: number, y: number, k: number, up: number): void {
    // a number that a word follows has none: the ring is the word's, as that strikes
    const { hoop, tail } = this, H = T.hoop, word = !this.small && this.sum >= X.from, u = (word ? this.crowned - X.fall.s : this.stands) / H.s;
    hoop.visible = u >= 0 && u < 1;
    if (hoop.visible) {
      const part = this.small ? M.hoop : 1, from = word ? H.word : Math.max(H.from * part, (this.wide * k) / (2 * H.r)); // not-look: half its width
      hoop.position.set(x, word ? this.wordY : y);
      hoop.scale.set(lerp(from, word ? H.to : from + H.run * part, outCubic(u)));
      hoop.alpha = H.a * (1 - u) ** 2;
    }
    tail.visible = up > 0;
    if (!tail.visible) return;
    tail.position.set(x, y + F.under * k);
    tail.scale.set(F.tail[0] * bell(up * 0.75), F.tail[1] * k); // not-look: it is longest near the end of the way
    tail.alpha = F.tailA * inCubic(2 * up);
  }
  /** the word falls, gives under its own blow, breathes, and falls into the sum as that crouches to go */
  private sign(): void {
    const { word, hotWord, crowned: t } = this, L = X.fall, gone = this.flight < NEVER ? clamp01(this.flight / X.out) : 0, into = inCubic(gone), on = t >= 0 && t < NEVER && gone < 1;
    word.visible = hotWord.visible = on;
    if (!on) return;
    const u = clamp01(t / L.s), r = t - L.s, high = 1 - u ** L.pow, ring = u < 1 ? 0 : X.ring.k * Math.exp(-r * X.ring.damp) * Math.cos(r * X.ring.w), k = this.snug * X.k * (u < 1 ? lerp(1, L.from, high) : 1 + X.breath * Math.sin(r * X.hz)) * lerp(1, X.end, into);
    word.position.set(MID, lerp(this.wordY - L.up * high, this.y, into));
    word.scale.set(k * (1 + ring * 0.6), k * (1 - ring)); // not-look: it widens less than it flattens
    const hot = u < 1 ? 0 : X.white * (1 - clamp01(r / X.whiteS)) ** 2;
    hotWord.visible = hot > 0;
    if (!hotWord.visible) return;
    hotWord.position.copyFrom(word.position);
    hotWord.scale.copyFrom(word.scale);
    hotWord.alpha = hot;
  }
}

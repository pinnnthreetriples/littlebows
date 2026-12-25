// The sum of a good win, great gold numbers where the field is free: it runs up faster and faster as the winners' stars fall into it, holds its breath a
// little under the whole, trembles, its places lock one after another with a blow, and its digits fly up into the counter. The digits: ../numerals.ts; every move is a function of the time since something happened.
import { Container } from "pixi.js";
import type { ArtName } from "../../../design/art";
import { ONE, reelsLook } from "../../../design/parts/reels";
import { digitsLook } from "../../../design/parts/reelsDigits";
import { tallyLook } from "../../../design/parts/reelsTally";
import { ticketsLook } from "../../../design/parts/reelsTickets";
import { winLook } from "../../../design/parts/reelsWin";
import { bell, clamp01, inCubic, inQuad, lerp, mixTint, outBack, outCubic, outQuad, smooth } from "../../../fx/curves";
import { Roll } from "../digits";
import { Numerals } from "../numerals";
import { triesForm } from "../../../i18n/reels/ru";
import { blink, middle, part, spr } from "../parts";
import { cut } from "../walled";
import { light } from "./lights";
import { deep } from "./room";

const T = tallyLook, D = T.digit, L = T.last, H = T.hang, Q = T.fall, F = T.fly, X = T.crown, M = T.small, S = T.snug, R = T.room, C = reelsLook.arch.counter, G = ticketsLook.ram, MID = reelsLook.stage.w / 2, HIGH = digitsLook.box[1];
/** what has not happened */
const NEVER = Infinity;
/** «ПОПЫТКА», «ПОПЫТКИ», «ПОПЫТОК» */
const TRIES = ["rl_w_try0", "rl_w_try1", "rl_w_try2"] as const satisfies readonly ArtName[];
/** how bright a blow still is `t` s after it */
const blow = (t: number): number => (t < 0 ? 0 : (1 - clamp01((t - R.blow.hold) / R.blow.out)) ** 2);

export class Tally {
  /** what the numbers stand in the light of: behind the console, whose gold stays clear; the numbers; the light over them */
  readonly back = new Container({ label: "tallyBack" });
  readonly body = new Container({ label: "tally" });
  readonly shine = new Container({ label: "tallyShine" });
  private readonly dark = middle(light("warm"));
  private readonly glow = middle(light("warm"));
  private readonly rays = spr("rl_vd_burst");
  private readonly numbers = new Numerals("rl_bw_star");
  private readonly row = this.numbers.row;
  private readonly hotRow = this.numbers.glow;
  private readonly plus = spr("rl_ct_plus", 0, 0, M.plusK);
  /** the word of a good win, over the sum; the white of its blow; s since it fell */
  private readonly word = spr("rl_w_cool");
  private readonly hotWord = blink("rl_w_cool");
  private crowned: number = NEVER;
  private wordY = 0;
  /** how high a place on the reels is; the sum is so much smaller where that is low; the height it was given */
  private cell = 0;
  private snug = 1;
  private asked = 0;
  /** a small win's: it stands on its line at once */
  private small = false;
  /** won attempts: they stand beside it in place of the star, it rams them */
  private gift = false;
  /** a word comes over it; how big that is */
  private worded = false;
  private wordK: number = X.k;
  private x: number = MID;
  private readonly tail = spr("rl_fm_streak");
  private readonly hoop = middle(light("hoop"));
  private readonly roll = new Roll();
  private y = 0;
  /** how wide it is, softly: a new place makes it longer */
  private long = 1;
  private sum = 1;
  private value = -1;
  /** how big a win it is, 0..1 */
  private share = 1;
  /** s since it sprang up; since it holds its breath, since its last number falls (not yet: `NEVER`); a punch, a star's knock, the whole sum, the flight's start */
  private t = 0;
  private hangs: number = NEVER;
  private falls: number = NEVER;
  /** how long that takes: till the last of its places has locked */
  private fallS: number = Q.s;
  private punch: number = NEVER;
  private knock: number = NEVER;
  private stands: number = NEVER;
  /** how many times sooner its word comes */
  private brisk = 1;
  private flight: number = NEVER;
  private flightS: number = F.s;
  /** s since the next spin took it away */
  private left: number = NEVER;
  private done: (() => void) | null = null;
  private whole: (() => void) | null = null;
  /** `beat`: an eighth of it has come */
  constructor(private readonly beat: () => void) {
    this.dark.tint = T.dark.tint;
    this.tail.anchor.set(0.9, 0.5); // not-look: the light's own middle in its picture
    this.tail.rotation = -Math.PI / 2;
    this.row.addChildAt(this.plus, 0);
    this.hoop.blendMode = this.tail.blendMode = this.hotWord.blendMode = "add";
    this.back.addChild(this.dark, this.rays, this.glow);
    // it is thrown up from behind the numbers and falls back behind them
    this.body.addChild(this.word, this.row);
    this.shine.addChild(this.tail, this.hoop, this.hotRow, this.hotWord);
    this.back.eventMode = this.body.eventMode = this.shine.eventMode = "none";
    this.hide();
  }
  /** how far from its middle its two ends are now */
  get half(): number {
    return (this.numbers.wide * this.row.scale.x) / 2;
  }
  /** where the stars fall into it */
  get at(): { x: number; y: number } {
    return { x: this.x, y: this.y };
  }
  /** Springs up at the height `y` in the light `hue` (`ring`: of its blow) and runs up to `sum` in `s` s, then holds its breath and its last number falls; resolves as that strikes. `share`: how big a win it is, 0..1. */
  count(sum: number, y: number, s: number, share: number, hue: number, ring: number): Promise<void> {
    this.small = this.gift = false;
    this.say("rl_w_cool", X.k);
    const first = Math.min(sum - 1, Math.ceil(sum * T.open.first));
    this.open(sum, MID, y, share, hue, ring, first);
    void this.roll.go(Math.min(sum - 1, Math.floor(sum * H.at)), s, inQuad).then(() => this.hangs === NEVER && (this.hangs = 0));
    this.step(0);
    return new Promise((done) => (this.whole = done));
  }
  /** A win too small for a count: the whole of it springs up at (x, y), on its line. How many s until the last of its places has struck: its blow comes with that. */
  pop(sum: number, x: number, y: number, hue: number, ring: number): number {
    this.small = true;
    this.gift = false;
    this.open(sum, x, y, 0, hue, ring, sum);
    const late = this.numbers.falling;
    this.stands = -late;
    this.step(0);
    return late;
  }
  /** Won attempts: «+`sum`» comes from the left and rams what was won, which stands in the room kept for it (`seat`); resolves as it strikes. Its word: `crown`. */
  tries(sum: number, y: number, share: number, hue: number, ring: number, room: number): Promise<void> {
    this.small = false;
    this.gift = true;
    this.say(TRIES[triesForm(sum)], ticketsLook.sum.word);
    this.open(sum, MID, y, share, hue, ring, sum, room);
    this.falls = 0;
    this.step(0);
    return new Promise((done) => (this.whole = done));
  }
  private say(word: ArtName, k: number): void {
    this.word.texture = this.hotWord.texture = part(word);
    this.wordK = k;
  }
  /** what stands in its light on its right: the middle of its place, how big the row is; how high */
  get seat(): number {
    return this.row.x + ((this.numbers.wide - this.numbers.tail) / 2) * this.row.scale.x;
  }
  get tall(): number {
    return this.row.scale.y;
  }
  get high(): number {
    return this.row.y;
  }
  /** Where a sum asked for at the height `y` stands: its foot is clear of the console's crest; so much smaller is all of it. */
  level(y: number): number {
    return y - S.up * clamp01(2 * this.low);
  }
  /** the height to ask for so that it stands at `y` */
  asks(y: number): number {
    return y + S.up * clamp01(2 * this.low);
  }
  get fit(): number {
    return this.snug;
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
  /** a good win's word strikes `s` s from now, its middle at the height `y` */
  crown(y: number, s: number = X.strike): void {
    const up = this.asked - y;
    // over a smaller sum it stands nearer to it, in a row of its own it stays there
    this.wordY = Math.abs(up - X.y) < 1 ? this.y - up * this.snug : y;
    this.crowned = X.fall.s - s;
    this.brisk = 1;
  }
  /** a finger is in a hurry and the word has not struck: it comes at once */
  hasten(): void {
    this.brisk = X.hasty;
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
  private open(sum: number, x: number, y: number, share: number, hue: number, ring: number, first: number, room: number = digitsLook.star.w): void {
    this.x = x;
    this.asked = y;
    this.y = this.small ? y : this.level(y);
    this.sum = sum;
    this.share = share;
    this.crowned = NEVER;
    this.worded = this.gift || (!this.small && sum >= X.from);
    this.plus.visible = this.small || this.gift;
    this.t = 0;
    this.value = -1;
    this.numbers.bare = this.gift;
    this.numbers.tail = room;
    this.numbers.clear();
    this.numbers.lead = this.plus.visible ? M.plus : 0;
    this.hangs = this.falls = this.punch = this.knock = this.stands = this.flight = this.left = NEVER;
    this.back.alpha = this.body.alpha = this.shine.alpha = 1;
    this.back.visible = this.body.visible = this.shine.visible = true;
    this.hoop.tint = ring;
    this.glow.tint = mixTint(T.glow.tint, deep(hue), this.gilt ? 0 : T.glow.hue);
    this.rays.tint = this.gift ? ticketsLook.tail.home : mixTint(winLook.colors.white, hue, T.rays.tint);
    this.roll.set(first);
    this.value = first;
    this.numbers.now(first, this.gift);
    // it is measured at once: what strikes with it asks how wide it is
    this.numbers.step(0, 1, -1, 0, 0);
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
    this.numbers.press(L.give, L.white);
    this.numbers.sweep();
    const { whole } = this;
    this.whole = null;
    whole?.();
  }
  /** up into the counter, in a hurry if `quick`; resolves when it is there */
  fly(quick = false): Promise<void> {
    this.flight = 0;
    this.flightS = quick || this.small ? M.flyS : F.s;
    return new Promise((done) => (this.done = done));
  }
  /** the next spin takes it away wherever it is: it goes out in a moment */
  stop(): void {
    if (this.left === NEVER) this.left = 0;
    this.finish();
  }
  private hide(): void {
    this.back.visible = this.body.visible = this.shine.visible = false;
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
      this.numbers.press(T.punch.give, T.punch.white);
      this.beat();
    }
    this.value = v;
    this.numbers.write(v);
  }
  step(dt: number): void {
    if (!this.body.visible) return;
    this.t += dt;
    this.punch += dt;
    this.knock += dt;
    const waits = this.stands < 0;
    this.stands += dt;
    // the last place of a small one has struck: all of it gives
    if (waits && this.stands >= 0) this.numbers.press(L.give, L.white);
    this.flight += dt;
    this.left += dt;
    this.crowned += this.crowned < X.fall.s ? dt * this.brisk : dt;
    if (this.left < NEVER) this.back.alpha = this.body.alpha = this.shine.alpha = Math.max(0, 1 - this.left / T.offS);
    if (this.roll.moving) {
      this.roll.step(dt);
      this.write(Math.floor(this.roll.v));
    } else if (this.hangs < NEVER) {
      this.hangs += dt;
      if (this.hangs >= H.s) {
        this.hangs = NEVER;
        this.falls = 0;
        this.value = this.sum;
        this.fallS = Math.max(Q.s, this.numbers.land(this.sum));
      }
    } else if (this.falls < NEVER && (this.falls += dt) >= (this.gift ? G.s : this.fallS)) this.land();
    const share = clamp01(this.value / this.sum), fit = 1 - Math.exp(-dt * D.fit), go = this.flight < NEVER ? clamp01(this.flight / this.flightS) : 0, hang = this.hangs < NEVER ? clamp01(this.hangs / H.s) : 0, draw = 1 - lerp(H.draw[0], H.draw[1], this.share) * outQuad(hang);
    this.long = this.t < T.open.s / 2 ? this.numbers.wide : lerp(this.long, this.numbers.wide, fit);
    const { long, row, hotRow } = this;
    const still = this.stands >= 0 && this.stands < NEVER;
    const hit = still ? clamp01(1 - this.stands / L.s) : 0, punch = clamp01(1 - this.punch / T.punch.s), full = lerp(D.grow[1], D.grow[2], this.share), whole = this.snug * (this.small ? M.k : lerp(full * D.grow[0], full, share)), O = this.small ? M : T.open;
    const ring = still ? L.k * Math.exp(-this.stands * L.damp) * Math.cos(this.stands * L.w) : 0;
    const size = draw * Math.min(D.inner / long, Math.min(whole, D.room / long) * lerp(O.from, 1, outBack(this.t / O.s, O.over)) * (1 + T.punch.k * punch * punch + T.knock.k * bell(this.knock / T.knock.s) + (still ? L.breath * Math.sin(this.stands * L.hz) : 0))) * (this.falls < NEVER && !this.gift ? lerp(Math.min(Q.from, Q.most / (long * Math.min(whole, D.room / long))), 1, clamp01(this.falls / this.fallS) ** Q.pow) : 1);
    // its digits go one after another, each by itself: the row stays
    const up = Math.pow(go, F.pow), k = size, { x, y } = this, away = 1 - smooth(0, F.crouch * 2, go);
    // won attempts: it comes from the side, faster and faster
    const come = this.gift && this.falls < NEVER ? 1 - clamp01(this.falls / G.s) ** G.pow : 0;
    this.put(k, x + G.x * come, y, ring, hang);
    row.rotation = hotRow.rotation = G.lean * come;
    this.digits(dt, hit, go);
    this.inside();
    this.behind(k, x, y, share * lerp(1, H.low, hang), hit, away);
    this.trail(x, y, k, up, go);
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
    row.alpha = clamp01((this.t - T.open.wait) / T.open.inS) * cut(row.x, (this.long * k) / 2); // not-look: half its width
    hotRow.position.copyFrom(row.position);
    hotRow.scale.copyFrom(row.scale);
  }
  /** the star has leapt out faster than the row grows smaller: the whole row stays on the screen */
  private inside(): void {
    const { row } = this, over = (2 * this.numbers.reach * row.scale.x) / D.inner;
    if (over <= 1 || this.flight < NEVER) return;
    row.scale.set(row.scale.x / over, row.scale.y / over);
    this.hotRow.scale.copyFrom(row.scale);
  }
  /** the digits' own time; `go`: how far they are on their way up */
  private digits(dt: number, hit: number, go: number): void {
    const { numbers, row, plus } = this;
    numbers.heat = L.white * hit * hit;
    numbers.step(dt, 1, this.flight < NEVER ? go : -1, (C.x - row.x) / row.scale.x, (C.y - row.y) / row.scale.y);
    plus.x = (M.plus - numbers.wide) / 2;
    plus.alpha = 1 - clamp01(go / F.crouch);
  }
  /** what it stands in the light of; `a`: how much of it is left as it leaves */
  private behind(k: number, x: number, y: number, share: number, hit: number, a: number): void {
    const { dark, glow, rays } = this, on = a * clamp01(this.t / T.open.s), soon = a * clamp01(this.t / T.open.inS), w = this.long * k, h = HIGH * k, G = T.glow, beat = 1 + G.pulse * (share * Math.sin(this.t * G.hz) + hit);
    // on its way up it has left its light: that is not drawn as nothing over half the screen
    this.back.visible = a > 0;
    if (!this.back.visible) return;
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
  private trail(x: number, y: number, k: number, up: number, go: number): void {
    // a number that a word follows has none: the ring is the word's, as that strikes
    const { hoop, tail } = this, H = T.hoop, word = this.worded, u = (word ? this.crowned - X.fall.s : this.stands) / H.s;
    hoop.visible = u >= 0 && u < 1;
    if (hoop.visible) {
      const part = this.small ? M.hoop : 1, from = word ? H.word : Math.max(H.from * part, (this.long * k) / (2 * H.r)); // not-look: half its width
      hoop.position.set(x, word ? this.wordY : y);
      hoop.scale.set(lerp(from, word ? H.to : from + H.run * part, outCubic(u)));
      hoop.alpha = H.a * (1 - u) ** 2;
    }
    tail.visible = go > F.crouch;
    if (!tail.visible) return;
    tail.position.set(lerp(x, C.x, up), lerp(y + F.under * k, C.y, up));
    tail.scale.set(F.tail[0] * bell(up * 0.75), F.tail[1] * k); // not-look: it is longest near the end of the way
    tail.alpha = F.tailA * inCubic(2 * up);
  }
  /** the word is thrown up from behind the numbers, hangs, slams, gives under its own blow, breathes, and falls into the sum as that crouches to go */
  private sign(): void {
    const { word, hotWord, crowned: t } = this, L = X.fall, gone = this.flight < NEVER ? clamp01(this.flight / X.out) : 0, into = inCubic(gone), on = t >= 0 && t < NEVER && gone < 1;
    word.visible = on;
    if (!on) return void (hotWord.visible = false);
    const u = clamp01(t / L.s), r = t - L.s, up = outCubic(u / L.top), high = 1 - clamp01((u - L.top) / (1 - L.top)) ** L.pow, ring = u < 1 ? 0 : X.ring.k * Math.exp(-r * X.ring.damp) * Math.cos(r * X.ring.w), whole = this.snug * this.wordK;
    const k = whole * (u < 1 ? lerp(1, Math.min(L.from, D.inner / (word.texture.orig.width * whole)), high) * lerp(L.born, 1, up) : 1 + X.breath * Math.sin(r * X.hz)) * lerp(1, X.end, into);
    word.position.set(MID, lerp(lerp(this.y, this.wordY - L.up * high, up), this.y, into));
    word.rotation = L.lean * (1 - up);
    word.scale.set(k * (1 + ring * 0.6), k * (1 - ring)); // not-look: it widens less than it flattens
    const hot = u < 1 ? 0 : X.white * (1 - clamp01(r / X.whiteS)) ** 2;
    hotWord.visible = hot > 0;
    if (!hotWord.visible) return;
    hotWord.position.copyFrom(word.position);
    hotWord.scale.copyFrom(word.scale);
    hotWord.alpha = hot;
  }
}
